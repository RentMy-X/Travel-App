"""
Makes data/surface.bin: which roads are tar, gravel or unknown in Africa south of the equator, for src/lib/surface.ts.

    pip install pyarrow shapely numpy
    python scripts/surface/build.py CACHE_DIR [RELEASE]

Source: Overture Maps, theme transportation (OpenStreetMap data, ODbL). RELEASE is a folder such as 2026-12-16.0; without it
the newest one on S3 is used. Downloads go to CACHE_DIR (about 1 GB), so that a run that stopped goes on where it was.

The file: 4 bytes with the length of the header, the header (JSON), then a deflated block per tile of 1 by 1 degree. A block has, for tar, gravel
and unknown in turn: the number of lines, the points in each line, then all longitudes and all latitudes, as differences in units of
`q` degrees. All numbers are zigzag varints.
"""
import collections
import json
import os
import sys
import time
import zlib
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely as sh
import shapely.ops

BUCKET = "overturemaps-us-west-2/release"
WEST, SOUTH, EAST, NORTH = 8, -35, 51, 0
ROADS = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified"]
# Some through roads are only drawn as a track (part of the R355 through the Tankwa Karoo): long or named ones count too.
TRACK_KM = 3
TAR, GRAVEL, UNKNOWN = 0, 1, 2
KIND = {"paved": TAR, "paving_stones": TAR, "metal": TAR, "unpaved": GRAVEL, "gravel": GRAVEL, "dirt": GRAVEL}
Q = 5e-5  # about 5 m
SIMPLE = 1e-4  # about 10 m
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "data", "surface.bin")


def s3():
    return fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"), request_timeout=60, connect_timeout=10)


def download(cache, release):
    """The row groups that touch the area, with only the roads and columns that are needed."""
    store = s3()
    release = release or max(f.base_name for f in store.get_file_info(fs.FileSelector(BUCKET)) if f.base_name[:2] == "20")
    cache = os.path.join(cache, release)
    os.makedirs(cache, exist_ok=True)
    files = [f.path for f in store.get_file_info(fs.FileSelector(f"{BUCKET}/{release}/theme=transportation/type=segment"))]

    def groups(path):
        meta = pq.ParquetFile(store.open_input_file(path)).metadata
        col = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
        out = []
        for r in range(meta.num_row_groups):
            s = {c: meta.row_group(r).column(col[f"bbox.{c}"]).statistics for c in ("xmin", "xmax", "ymin", "ymax")}
            if s["xmax"].max > WEST and s["xmin"].min < EAST and s["ymax"].max > SOUTH and s["ymin"].min < NORTH:
                out.append((path, r))
        return out

    def get(job):
        path, r = job
        to = os.path.join(cache, f"{os.path.basename(path)[:10]}-{r}.parquet")
        if os.path.exists(to):
            return
        for tries in range(4):
            try:
                t = pq.ParquetFile(store.open_input_file(path), pre_buffer=True).read_row_group(r, columns=["class", "road_surface", "names.primary", "geometry"])
                t = pa.table({"class": t["class"], "road_surface": t["road_surface"], "name": pc.struct_field(t["names"], "primary"), "geometry": t["geometry"]})
                t = t.filter(pc.is_in(t["class"], pa.array([*ROADS, "track"])))
                g = sh.from_wkb(t["geometry"].to_numpy())
                far = sh.length(g) * 105 >= TRACK_KM
                t = t.filter(pc.or_(pc.or_(pc.not_equal(t["class"], "track"), pc.is_valid(t["name"])), pa.array(far)))
                pq.write_table(t, to + ".part")
                os.replace(to + ".part", to)
                return
            except OSError as e:
                if tries == 3:
                    raise e
                time.sleep(2**tries)

    with ThreadPoolExecutor(24) as pool:
        jobs = [j for js in pool.map(groups, files) for j in js]
        list(pool.map(get, jobs))
    print(release, len(jobs), "parts")
    return cache, release


def pieces(cache):
    """Every road as lines of one surface each: [tar, gravel, unknown]."""
    t = ds.dataset(cache, format="parquet", exclude_invalid_files=False).to_table(columns=["geometry", "road_surface"])
    lines = [[], [], []]
    for g, rules in zip(sh.from_wkb(t["geometry"].to_numpy()), t["road_surface"].to_pylist()):
        rules = rules or []
        if not any(r["between"] for r in rules):
            lines[KIND.get(rules[0]["value"], UNKNOWN) if rules else UNKNOWN].append(g)
            continue
        cuts = sorted({0, 1, *(c for r in rules for c in r["between"] or [])})
        for a, b in zip(cuts, cuts[1:]):
            if b - a < 1e-6:
                continue
            kind = UNKNOWN
            for r in rules:
                x, y = r["between"] or (0, 1)
                if x <= (a + b) / 2 <= y:
                    kind = KIND.get(r["value"], UNKNOWN)
            lines[kind].append(shapely.ops.substring(g, a, b, normalized=True))
    return lines


def varints(a):
    a = np.asarray(a, dtype=np.int64)
    a = (a << 1) ^ (a >> 63)
    n = np.maximum(1, np.ceil(np.log2(a + 1) / 7)).astype(int)
    out = np.zeros(n.sum(), np.uint8)
    first = np.cumsum(n) - n
    for i in range(n.max()):
        m = n > i
        out[first[m] + i] = ((a[m] >> (7 * i)) & 127) | np.where(n[m] > i + 1, 128, 0)
    return out.tobytes()


def block(kinds):
    out = b""
    for lines in kinds:
        if not lines:
            out += varints([0])
            continue
        p = sh.simplify(sh.get_parts(sh.line_merge(sh.multilinestrings(sh.get_parts(np.array(lines))))), SIMPLE, preserve_topology=False)
        xy, line = sh.get_coordinates(p, return_index=True)
        d = np.diff(np.round(xy / Q).astype(np.int64), axis=0, prepend=0)
        out += varints([len(p)]) + varints(np.bincount(line)) + varints(d[:, 0]) + varints(d[:, 1])
    return zlib.compress(out, 9)


def main():
    cache, release = download(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    tiles = collections.defaultdict(lambda: [[], [], []])
    for kind, lines in enumerate(pieces(cache)):
        lines = sh.simplify(np.array(lines), SIMPLE, preserve_topology=False)
        for l, (w, s, e, n) in zip(lines, np.floor(sh.bounds(lines))):
            for x in range(int(max(w, WEST)), int(min(e, EAST - 1)) + 1):
                for y in range(int(max(s, SOUTH)), int(min(n, NORTH - 1)) + 1):
                    tiles[x, y][kind].append(l)
    at, blocks, index = 0, [], {}
    for (x, y), kinds in sorted(tiles.items()):
        b = block(kinds)
        index[f"{x},{y}"] = [at, len(b)]
        blocks.append(b)
        at += len(b)
    head = json.dumps({"release": release, "area": [WEST, SOUTH, EAST, NORTH], "q": Q, "tiles": index}, separators=(",", ":")).encode()
    with open(OUT, "wb") as f:
        f.write(len(head).to_bytes(4, "little") + head + b"".join(blocks))
    print(len(tiles), "tiles,", round(os.path.getsize(OUT) / 1e6, 1), "MB")


main()
