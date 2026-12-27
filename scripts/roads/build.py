"""
Makes data/roads.bin: the roads of Africa south of the equator, for where a day is gravel (src/lib/surface.ts) and for finding a road that
is mostly tar or mostly gravel (src/lib/finder.ts).

    pip install pyarrow shapely numpy scipy
    python scripts/roads/build.py CACHE_DIR [RELEASE]

Source: Overture Maps, themes transportation, base and divisions (OpenStreetMap data, ODbL). RELEASE is a folder such as 2026-12-16.0; without it
the newest one on S3 is used. Downloads go to CACHE_DIR (about 1 GB), so that a run that stopped goes on where it was.

The file: 4 bytes with the length of the header, the header (JSON), then a deflated block per tile of 1 by 1 degree. Roads are cut at every
junction, and a road is in the tile where it starts. A block has, for each kind of road in it: the kind, the number of roads, the points in
each, their lengths in units of 10 m, then all longitudes and all latitudes, as differences in units of `q` degrees. All numbers are zigzag
varints. Kind = surface (0 tar, 1 gravel, 2 unknown) + 3 * class (as in ROADS) + 24 when it is in a national park, + 48 when it goes over a
border.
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
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

BUCKET = "overturemaps-us-west-2/release"
WEST, SOUTH, EAST, NORTH = 8, -35, 51, 0
ROADS = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "track"]
# Some through roads are only drawn as a track (part of the R355 through the Tankwa Karoo): long or named ones count too.
TRACK_KM = 3
TAR, GRAVEL, UNKNOWN = 0, 1, 2
PARK = 24
BORDER = 48  # goes into another country
KIND = {"paved": TAR, "paving_stones": TAR, "metal": TAR, "unpaved": GRAVEL, "gravel": GRAVEL, "dirt": GRAVEL}
# Worked on in strips of this many degrees, because the whole area at once takes more memory than a GitHub runner has.
STRIP = 6
Q = 5e-5  # about 5 m
SIMPLE = 1e-4  # about 10 m
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "data", "roads.bin")


def s3():
    return fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"), request_timeout=60, connect_timeout=10)


def closed(rules):
    """Private, or not for motorcycles."""
    for r in rules or []:
        w = r["when"] or {}
        if r["access_type"] == "denied" and not any(w.get(k) for k in ("heading", "during", "using", "recognized", "vehicle")):
            if not w.get("mode") or {"motorcycle", "motor_vehicle", "vehicle"} & set(w["mode"]):
                # "Denied, but motor vehicles may": a road for them after all.
                if not any(x["access_type"] != "denied" and {"motorcycle", "motor_vehicle", "vehicle"} & set((x["when"] or {}).get("mode") or []) for x in rules):
                    return True
    return False


def download(cache, release):
    """The row groups that touch the area, with only the roads and columns that are needed; and the national parks."""
    store = s3()
    release = release or max(f.base_name for f in store.get_file_info(fs.FileSelector(BUCKET)) if f.base_name[:2] == "20")
    cache = os.path.join(cache, release)
    os.makedirs(cache, exist_ok=True)

    def files(theme):
        return [f.path for f in store.get_file_info(fs.FileSelector(f"{BUCKET}/{release}/theme={theme}"))]

    def groups(path):
        meta = pq.ParquetFile(store.open_input_file(path)).metadata
        col = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
        out = []
        for r in range(meta.num_row_groups):
            s = {c: meta.row_group(r).column(col[f"bbox.{c}"]).statistics for c in ("xmin", "xmax", "ymin", "ymax")}
            if s["xmax"].max > WEST and s["xmin"].min < EAST and s["ymax"].max > SOUTH and s["ymin"].min < NORTH:
                out.append((path, r))
        return out

    def fetch(job, name, read):
        path, r = job
        to = os.path.join(cache, name, f"{os.path.basename(path)[:10]}-{r}.parquet")
        if os.path.exists(to):
            return
        for tries in range(4):
            try:
                pq.write_table(read(pq.ParquetFile(store.open_input_file(path), pre_buffer=True), r), to + ".part")
                os.replace(to + ".part", to)
                return
            except OSError as e:
                if tries == 3:
                    raise e
                time.sleep(2**tries)

    def roads(f, r):
        t = f.read_row_group(r, columns=["class", "road_surface", "names.primary", "access_restrictions", "geometry"])
        t = pa.table({"class": t["class"], "road_surface": t["road_surface"], "name": pc.struct_field(t["names"], "primary"), "access": t["access_restrictions"], "geometry": t["geometry"]})
        t = t.filter(pc.is_in(t["class"], pa.array(ROADS)))
        far = sh.length(sh.from_wkb(t["geometry"].to_numpy())) * 105 >= TRACK_KM
        t = t.filter(pc.or_(pc.or_(pc.not_equal(t["class"], "track"), pc.is_valid(t["name"])), pa.array(far)))
        return t.filter(pa.array([not closed(a) for a in t["access"].to_pylist()], pa.bool_())).select(["class", "road_surface", "geometry"])

    def parks(f, r):
        t = f.read_row_group(r, columns=["class", "geometry"])
        return t.filter(pc.equal(t["class"], "national_park"))

    def borders(f, r):
        t = f.read_row_group(r, columns=["subtype", "class", "geometry"])
        return t.filter(pc.and_(pc.equal(t["subtype"], "country"), pc.equal(t["class"], "land")))

    with ThreadPoolExecutor(24) as pool:
        for name, theme, read in ("roads", "transportation/type=segment", roads), ("parks", "base/type=land_use", parks), ("borders", "divisions/type=division_boundary", borders):
            os.makedirs(os.path.join(cache, name), exist_ok=True)
            jobs = [j for js in pool.map(groups, files(theme)) for j in js]
            list(pool.map(lambda j: fetch(j, name, read), jobs))
            print(release, name, len(jobs), "parts")
    return cache, release


def strips(cache):
    """The roads that touch each strip, from west to east."""
    out = {x: [] for x in range(WEST, EAST, STRIP)}

    def split(f):
        t = f.to_table()
        b = sh.bounds(sh.from_wkb(t["geometry"].to_numpy()))
        return [(x, t.filter(pa.array((b[:, 2] >= x) & (b[:, 0] < x + STRIP)))) for x in out] if len(t) else []

    with ThreadPoolExecutor(4) as pool:
        for parts in pool.map(split, ds.dataset(os.path.join(cache, "roads"), format="parquet").get_fragments()):
            for x, t in parts:
                out[x].append(t)
    for x in list(out):
        yield x, pa.concat_tables(out.pop(x))


def pieces(t):
    """Every road as lines of one surface each, and their kinds."""
    lines, kinds = [], []
    for g, c, rules in zip(sh.from_wkb(t["geometry"].to_numpy()), t["class"].to_pylist(), t["road_surface"].to_pylist()):
        rules, c = rules or [], ROADS.index(c) * 3
        if not any(r["between"] for r in rules):
            lines.append(g)
            kinds.append(c + (KIND.get(rules[0]["value"], UNKNOWN) if rules else UNKNOWN))
            continue
        cuts = sorted({0, 1, *(x for r in rules for x in r["between"] or [])})
        for a, b in zip(cuts, cuts[1:]):
            if b - a < 1e-6:
                continue
            kind = UNKNOWN
            for r in rules:
                x, y = r["between"] or (0, 1)
                if x <= (a + b) / 2 <= y:
                    kind = KIND.get(r["value"], UNKNOWN)
            lines.append(shapely.ops.substring(g, a, b, normalized=True))
            kinds.append(c + kind)
    return np.array(lines), np.array(kinds)


def ends(xy, first, last):
    """A number per place for the first and the last point of each line."""
    key = np.round(xy[np.r_[first, last]] * 1e6).astype(np.int64)
    places, at = np.unique(key[:, 0] * 10**10 + key[:, 1], return_inverse=True)
    return at[: len(first)], at[len(first) :], len(places)


def network(lines, kinds, west):
    """
    The roads that start in a strip, cut at every junction, and joined again where a road only goes on. With their length in km.
    A road is always cut where it comes into another strip, so that every part is in exactly one of them.
    """
    xy, line = sh.get_coordinates(lines, return_index=True)
    key = np.round(xy * 1e6).astype(np.int64)
    _, at, many = np.unique(key[:, 0] * 10**10 + key[:, 1], return_inverse=True, return_counts=True)
    shared = many[at] > 1
    del key, at, many, lines  # these are large: without this the job needs more memory than a GitHub runner has
    new = np.r_[True, line[1:] != line[:-1]]
    end = new | np.r_[new[1:], True]
    strip = np.floor((xy[:, 0] - WEST) / STRIP)
    enters = ~new & np.r_[False, strip[1:] != strip[:-1]]
    cut = np.flatnonzero((shared | enters) & ~end)
    # A point where a road is cut is there twice: at the end of one part and at the start of the next.
    order = np.sort(np.r_[np.arange(len(xy)), cut])
    again = np.r_[False, order[1:] == order[:-1]]
    part = np.cumsum(new[order] | again) - 1
    xy, line, enters = xy[order], line[order], enters[order]
    first = np.flatnonzero(np.r_[True, part[1:] != part[:-1]])
    last = np.r_[first[1:], len(xy)] - 1
    lines, kinds = sh.linestrings(xy, indices=part), kinds[line[first]]
    here = (xy[first, 0] >= west) & (xy[first, 0] < west + STRIP)

    a, b, n = ends(xy, first, last)
    degree = np.bincount(np.r_[a, b], minlength=n)
    degree[np.r_[a[enters[first]], b[enters[last]]]] = 9
    a, b, lines, kinds = a[here], b[here], lines[here], kinds[here]
    # Places where two parts of the same kind meet and nothing else does.
    place, edge = np.r_[a, b], np.tile(np.arange(len(a)), 2)
    o = np.argsort(place, kind="stable")
    place, edge = place[o], edge[o]
    i = np.flatnonzero((place[1:] == place[:-1]) & (degree[place[1:]] == 2))
    x, y = edge[i], edge[i + 1]
    ok = (kinds[x] == kinds[y]) & (x != y)
    _, group = connected_components(coo_matrix((np.ones(ok.sum()), (x[ok], y[ok])), shape=(len(a), len(a))), directed=False)
    o = np.argsort(group, kind="stable")
    group, one = group[o], np.unique(group[o], return_index=True)[1]
    joined = sh.line_merge(sh.multilinestrings(lines[o], indices=group))
    kinds = kinds[o][one]
    parts, whose = sh.get_parts(joined, return_index=True)
    kinds = kinds[whose]

    xy, line = sh.get_coordinates(parts, return_index=True)
    r = np.radians(xy)
    d = np.r_[0, 6371 * np.hypot(np.diff(r[:, 0]) * np.cos(r[1:, 1]), np.diff(r[:, 1]))]
    d[np.r_[True, line[1:] != line[:-1]]] = 0
    return parts, kinds, np.bincount(line, d)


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


def block(lines, kinds, km):
    out = []
    for kind in np.unique(kinds):
        m = kinds == kind
        xy, line = sh.get_coordinates(lines[m], return_index=True)
        d = np.diff(np.round(xy / Q).astype(np.int64), axis=0, prepend=0)
        out += [varints([kind, m.sum()]), varints(np.bincount(line)), varints(np.round(km[m] * 100)), varints(d[:, 0]), varints(d[:, 1])]
    return zlib.compress(b"".join(out), 9)


def main():
    cache, release = download(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    parks = sh.make_valid(sh.from_wkb(ds.dataset(os.path.join(cache, "parks"), format="parquet").to_table()["geometry"].to_numpy()))
    inside = sh.STRtree(parks)
    borders = sh.from_wkb(ds.dataset(os.path.join(cache, "borders"), format="parquet").to_table()["geometry"].to_numpy())
    # In short pieces, so that only what is near a road has to be compared.
    borders = [sh.linestrings(c[i : i + 20]) for g in sh.get_parts(borders) for c in [sh.get_coordinates(g)] for i in range(0, len(c) - 1, 19)]
    borders = sh.STRtree(borders)
    tiles, roads, total = collections.defaultdict(list), 0, 0
    for west, t in strips(cache):
        lines, kinds, km = network(*pieces(t), west)
        kinds[np.unique(inside.query(sh.line_interpolate_point(lines, 0.5, normalized=True), "intersects")[0])] += PARK
        kinds[np.unique(borders.query(lines, "intersects")[0])] += BORDER
        lines = sh.simplify(lines, SIMPLE, preserve_topology=False)
        start = np.floor(sh.get_coordinates(sh.get_point(lines, 0))).astype(int)
        for x, y in np.unique(start, axis=0):
            if not (WEST <= x < EAST and SOUTH <= y < NORTH):
                continue
            m = (start == (x, y)).all(axis=1)
            tiles[f"{x},{y}"].append((lines[m], kinds[m], km[m]))  # a road joined at the edge of a strip can start in the next one
            roads, total = roads + m.sum(), total + km[m].sum()
        print(west, len(lines), "roads,", (kinds >= BORDER).sum(), "over a border", flush=True)
    at, blocks, index = 0, [], {}
    for name in sorted(tiles):
        b = block(*(np.concatenate(x) for x in zip(*tiles.pop(name))))
        index[name] = [at, len(b)]
        blocks.append(b)
        at += len(b)
    head = json.dumps({"release": release, "area": [WEST, SOUTH, EAST, NORTH], "q": Q, "tiles": index}, separators=(",", ":")).encode()
    with open(OUT, "wb") as f:
        f.write(len(head).to_bytes(4, "little") + head + b"".join(blocks))
    print(roads, "roads,", round(total), "km,", len(blocks), "tiles,", round(os.path.getsize(OUT) / 1e6, 1), "MB")


main()
