"""
Makes data/stays.json.gz: places to stay in Africa south of the equator, for the place search (src/lib/stays.ts). OpenStreetMap, which the map
service searches, misses many guest farms ("Wandersheim" near Lüneburg, Dec 30 2026).

    pip install pyarrow numpy scipy
    python scripts/places/stays.py CACHE_DIR [RELEASE]

Sources: Overture Maps (overturemaps.org), theme places (CDLA-Permissive 2.0, Apache 2.0 and CC0), and for the nearest town theme divisions
(OpenStreetMap data, ODbL). RELEASE is a folder such as 2026-12-16.0; without it the newest one on S3 is used. What was read stays in CACHE_DIR.

The file: {"release", "towns": [[name, province, country code]], "stays": [[name, kind, lat, lon, town, near]]}. town: the place in `towns`;
near: 1 when it lies outside that town.
"""
import gzip
import json
import os
import re
import sys
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq
from scipy.spatial import cKDTree

BUCKET = "overturemaps-us-west-2/release"
WEST, SOUTH, EAST, NORTH = 8, -35, 51, 0  # as the roads (scripts/roads/build.py)
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "data", "stays.json.gz")
# How sure Overture is that a place exists, from 0 to 1. Lower ones are often closed, or somebody's home page.
SURE = 0.6
TOWN_KM = 10  # a town or city this close says more than a hamlet closer by
IN_KM = 3  # this close to the middle of a town is in it
OUTER_KM = 8  # a "suburb" this far from every town is a village of its own (Lüneburg)
KM = 6371
# Without a kind the app says "Place to stay". Overture's "hotel" is often a guest house or a lodge, so only a name with Hotel in it counts as one.
KINDS = {
    "lodge": "Lodge", "holiday_rental_home": "Self-catering", "bed_and_breakfast": "B&B", "campground": "Camp site", "resort": "Resort",
    "beach_resort": "Resort", "hostel": "Backpackers", "cottage": "Cottage", "service_apartment": "Self-catering", "cabin": "Cabin", "guest_house": "Guest house",
    "motel": "Motel", "rv_park": "Caravan park", "inn": "Inn", "self_catering_accommodation": "Self-catering", "country_house": "Guest house",
}


def read(s3, cache, release, theme, columns, keep):
    """The rows in the area that `keep` wants."""
    to = os.path.join(cache, release, theme.split("=")[-1] + ".parquet")
    if os.path.exists(to):
        return pq.read_table(to)
    os.makedirs(os.path.dirname(to), exist_ok=True)
    paths = [f.path for f in s3.get_file_info(fs.FileSelector(f"{BUCKET}/{release}/theme={theme}"))]

    def again(job):
        for tries in range(5):
            try:
                return job()
            except OSError:
                if tries == 4:
                    raise
                time.sleep(2**tries)

    def groups(path):
        meta = again(lambda: pq.ParquetFile(s3.open_input_file(path)).metadata)
        col = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
        out = []
        for r in range(meta.num_row_groups):
            s = {c: meta.row_group(r).column(col[f"bbox.{c}"]).statistics for c in ("xmin", "xmax", "ymin", "ymax")}
            if s["xmax"].max > WEST and s["xmin"].min < EAST and s["ymax"].max > SOUTH and s["ymin"].min < NORTH:
                out.append((path, r))
        return out

    def rows(job):
        t = again(lambda: pq.ParquetFile(s3.open_input_file(job[0]), pre_buffer=True).read_row_group(job[1], columns=columns + ["bbox"]))
        x, y = pc.struct_field(t["bbox"], "xmin"), pc.struct_field(t["bbox"], "ymin")
        t = t.filter(pc.and_(pc.and_(pc.greater(x, WEST), pc.less(x, EAST)), pc.and_(pc.greater(y, SOUTH), pc.less(y, NORTH))))
        return t.filter(keep(t)) if len(t) else t

    with ThreadPoolExecutor(24) as pool:
        t = pa.concat_tables(pool.map(rows, [j for js in pool.map(groups, paths) for j in js]))
    pq.write_table(t, to + ".part")
    os.replace(to + ".part", to)
    return t


def xyz(lat, lon):
    lat, lon = np.radians(lat), np.radians(lon)
    return np.c_[np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)] * KM


def plain(s):
    return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFD", s.lower()).encode("ascii", "ignore").decode()).strip()


def english(names):
    return dict(names["common"] or []).get("en") or names["primary"]


def main(cache, release=None):
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"), request_timeout=60, connect_timeout=10)
    release = release or max(f.base_name for f in s3.get_file_info(fs.FileSelector(BUCKET)) if f.base_name[:2] == "20")
    lodging = lambda t: pc.and_(pc.equal(pc.list_element(pc.if_else(pc.greater(pc.list_value_length(pc.struct_field(t["taxonomy"], "hierarchy")), 0), pc.struct_field(t["taxonomy"], "hierarchy"), pa.scalar([""], pa.list_(pa.string()))), 0), "lodging"), pc.greater_equal(t["confidence"], SURE))
    places = read(s3, cache, release, "places/type=place", ["names", "taxonomy", "confidence", "operating_status"], lodging).to_pylist()
    divisions = read(s3, cache, release, "divisions/type=division", ["names", "subtype", "class", "country", "hierarchies"], lambda t: pc.is_in(t["subtype"], pa.array(["locality", "macrohood", "region", "country"]))).to_pylist()

    at = lambda rs: np.array([(r["bbox"]["ymin"], r["bbox"]["xmin"]) for r in rs])
    real = [d for d in divisions if d["subtype"] == "locality" and d["names"]]
    big = cKDTree(xyz(*at([d for d in real if d["class"] in ("city", "town", "village")]).T))
    outer = [d for d in divisions if d["subtype"] == "macrohood" and d["names"]]
    outer = [d for d, far in zip(outer, big.query(xyz(*at(outer).T))[0] > OUTER_KM) if far]
    towns = real + outer
    here = xyz(*at(places).T)
    far, which = cKDTree(xyz(*at(towns).T)).query(here)
    known = [i for i, d in enumerate(towns) if d["class"] in ("city", "town")]
    far2, which2 = cKDTree(xyz(*at([towns[i] for i in known]).T)).query(here)
    near = far2 <= TOWN_KM
    far, which = np.where(near, far2, far), np.where(near, np.array(known)[which2 % len(known)], which)

    used, stays, seen = {}, [], set()
    order = sorted(range(len(places)), key=lambda i: -places[i]["confidence"])
    for i in order:
        p, d = places[i], towns[which[i]]
        name = re.sub(r"\s+", " ", (p["names"] or {}).get("primary") or "").strip()
        lat, lon = round(p["bbox"]["ymin"], 4), round(p["bbox"]["xmin"], 4)
        # Names in capitals and the like stay as their owners wrote them. The same name within about 1 km is the same place twice.
        spots = {(plain(name), round(lat * 100) + a, round(lon * 100) + b) for a in (-1, 0, 1) for b in (-1, 0, 1)}
        if not 3 <= len(name) <= 60 or len(plain(name)) < 3 or (p["operating_status"] or "open") != "open" or spots & seen:
            continue
        seen.add((plain(name), round(lat * 100), round(lon * 100)))
        up = {h["subtype"]: h["name"] for h in (d["hierarchies"] or [[]])[0]}
        town = (english(d["names"]), up.get("region") or "", d["country"] or "")
        kind = "Hotel" if re.search(r"\bhotel\b", name, re.I) else KINDS.get(p["taxonomy"]["primary"], "")
        stays.append([name, kind, lat, lon, used.setdefault(town, len(used)), int(far[i] > IN_KM)])
    stays.sort(key=lambda s: (s[2], s[3]))
    with gzip.GzipFile(OUT, "wb", 9, mtime=0) as f:
        f.write(json.dumps({"release": release, "towns": list(used), "stays": stays}, ensure_ascii=False, separators=(",", ":")).encode())
    print(release, len(stays), "places to stay,", len(used), "towns,", round(os.path.getsize(OUT) / 1e6, 2), "MB")


if __name__ == "__main__":
    main(*sys.argv[1:])
