"""
Makes src/data/known-towns.json: well-known towns worth riding through on a slow trip (src/lib/scenicRoads.ts).

    pip install pyarrow numpy scipy geonamescache
    python scripts/towns/known.py CACHE_DIR [RELEASE]

A town is well known when it has many places to stay and sights for the number of people who live there: Pienza (1,200 people) has 58 places to
stay, an ordinary town of that size a few. Sights count double. Checked for Tuscany, Provence and South Africa: Siena, Pienza, Montalcino, Orvieto,
Gordes, Moustiers-Sainte-Marie, Clarens, Dullstroom and Montagu come out on top.

Sources: Overture Maps (overturemaps.org), theme places (CDLA-Permissive 2.0, Apache 2.0 and CC0) and divisions (OpenStreetMap data, ODbL);
residents also from GeoNames (geonames.org, CC BY 4.0). RELEASE is a folder such as 2026-12-16.0; without it the newest one on S3 is used.
Reads about 200 million places, only the columns it needs. What was read stays in CACHE_DIR, so that a run that stopped goes on where it was.

The file: [name, lat, lon, value, night, country] per town, best first. The value goes from 0.5 to 1.2. night: 1 when it has three places to stay,
two to eat and fuel (the rule for a good overnight town in src/lib/suggestStops.ts), else 0.
"""
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import geonamescache
import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq
from scipy.spatial import cKDTree

BUCKET = "overturemaps-us-west-2/release"
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "src", "data", "known-towns.json")
KINDS = {
    "sight": r"historic_site|museum|monument|national_park|landmark|palace|castle|winery|scenic|visitor",
    "eat": r"restaurant",
    "fuel": r"gas_station",
}
NEAR_KM = 2  # what counts as in the town
APART_KM = 5  # of towns this close together only the one with the most to see and places to stay
LEAST = 25  # places to stay and sights
OWN = {("Wilderness", "ZA"), ("Hazyview", "ZA")}  # near a much bigger town, but no part of it
KM = 6371


def store():
    return fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"), request_timeout=60, connect_timeout=10)


def group(s3, path, r, columns):
    for tries in range(5):
        try:
            return pq.ParquetFile(s3.open_input_file(path), pre_buffer=True).read_row_group(r, columns=columns)
        except OSError:
            if tries == 4:
                raise
            time.sleep(2**tries)


def places(s3, cache, release):
    """Where the places to stay, sights and restaurants are: a file of [lat, lon] per kind for every file of the source."""
    for f in s3.get_file_info(fs.FileSelector(f"{BUCKET}/{release}/theme=places/type=place")):
        out = os.path.join(cache, f.base_name[:10] + ".npz")
        if os.path.exists(out):
            continue
        n = pq.ParquetFile(s3.open_input_file(f.path)).metadata.num_row_groups

        def one(r):
            t = group(s3, f.path, r, ["taxonomy", "confidence", "bbox"])
            t = t.filter(pc.greater(t["confidence"], 0.5))
            tax = pc.binary_join(pc.struct_field(t["taxonomy"].combine_chunks(), "hierarchy"), ".")
            box = t["bbox"].combine_chunks()
            at = np.c_[pc.struct_field(box, "ymin").to_numpy(zero_copy_only=False), pc.struct_field(box, "xmin").to_numpy(zero_copy_only=False)].astype(np.float32)
            text = pc.fill_null(tax, "")
            stay = pc.and_(pc.starts_with(text, "lodging"), pc.invert(pc.match_substring_regex(text, "rv_park|mobile")))
            return {"stay": at[stay.to_numpy(zero_copy_only=False)], **{k: at[pc.match_substring_regex(text, KINDS[k]).to_numpy(zero_copy_only=False)] for k in KINDS}}

        with ThreadPoolExecutor(16) as pool:
            parts = list(pool.map(one, range(n)))
        np.savez(out[:-4] + ".tmp.npz", **{k: np.concatenate([p[k] for p in parts]) for k in ("stay", *KINDS)})
        os.rename(out[:-4] + ".tmp.npz", out)
        print(f.base_name[:10], n, flush=True)
    files = [np.load(os.path.join(cache, x)) for x in sorted(os.listdir(cache)) if x.startswith("part") and x.endswith(".npz") and ".tmp" not in x]
    return {k: np.concatenate([x[k] for x in files]) for k in ("stay", *KINDS)}


def towns(s3, cache, release):
    out = os.path.join(cache, "towns.json")
    if not os.path.exists(out):
        rows = []
        for f in s3.get_file_info(fs.FileSelector(f"{BUCKET}/{release}/theme=divisions/type=division")):
            def one(r):
                t = group(s3, f.path, r, ["subtype", "class", "names", "population", "country", "bbox"])
                t = t.filter(pc.and_(pc.equal(t["subtype"], "locality"), pc.is_in(t["class"], pa.array(["village", "town", "city"]))))
                return [[dict(x["names"]["common"] or []).get("en") or x["names"]["primary"], x["bbox"]["ymin"], x["bbox"]["xmin"], x["population"] or 0, x["country"]] for x in t.to_pylist() if x["names"]]
            with ThreadPoolExecutor(8) as pool:
                for part in pool.map(one, range(pq.ParquetFile(s3.open_input_file(f.path)).metadata.num_row_groups)):
                    rows += part
        with open(out, "w") as h:
            json.dump(rows, h)
    with open(out) as h:
        return json.load(h)


def xyz(at):
    la, lo = np.radians(at[:, 0].astype(float)), np.radians(at[:, 1].astype(float))
    return np.c_[np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)] * KM


def latin(name):
    return all(ord(c) < 0x250 or 0x1E00 <= ord(c) < 0x1F00 or 0x2010 <= ord(c) < 0x2040 for c in name)


def main():
    s3, cache = store(), sys.argv[1]
    release = sys.argv[2] if len(sys.argv) > 2 else max(f.base_name for f in s3.get_file_info(fs.FileSelector(BUCKET)) if f.base_name[:2] == "20")
    cache = os.path.join(cache, release)
    os.makedirs(cache, exist_ok=True)
    rows = [t for t in towns(s3, cache, release) if t[0] and latin(t[0])]
    found = places(s3, cache, release)
    at = np.array([[t[1], t[2]] for t in rows])
    p = xyz(at)
    count = {k: cKDTree(xyz(v)).query_ball_point(p, NEAR_KM, return_length=True, workers=-1) for k, v in found.items()}
    keep = np.flatnonzero((count["stay"] + count["sight"] >= LEAST) & (count["eat"] >= 2))

    # Residents: the map's own number, or that of a place in GeoNames right there. A suburb or a village beside a much bigger town is left out.
    names = [c for c in geonamescache.GeonamesCache(min_city_population=500).get_cities().values()]
    size = np.array([c["population"] for c in names])
    tree = cKDTree(xyz(np.array([[c["latitude"], c["longitude"]] for c in names])))
    towns_kept = []
    for i in keep:
        near, around = (max((size[j] for j in tree.query_ball_point(p[i], km)), default=0) for km in (3, 12))
        people = max(rows[i][3], near)
        if around > 20_000 and around > 4 * people and (rows[i][0], rows[i][4]) not in OWN:
            continue
        score = (count["stay"][i] + 2 * count["sight"][i]) / np.sqrt(max(people, 1500) / 1000)
        value = float(np.clip(np.log(max(score, 1) / 8) / np.log(5), 0, 1.2))
        towns_kept.append((int(count["stay"][i] + 2 * count["sight"][i]), value, i))
    towns_kept.sort(key=lambda t: -t[0])
    spots = cKDTree(p[[t[2] for t in towns_kept]])
    gone, out = set(), []
    for n, (_, value, i) in enumerate(towns_kept):
        if n in gone:
            continue
        gone.update(j for j in spots.query_ball_point(p[i], APART_KM) if j > n)
        if value >= 0.5:
            out.append([rows[i][0], round(rows[i][1], 4), round(rows[i][2], 4), round(value, 2), int(count["stay"][i] >= 3 and count["fuel"][i] > 0), rows[i][4]])
    out.sort(key=lambda t: (-t[3], t[0]))
    with open(OUT, "w") as h:
        h.write("[\n" + ",\n".join(json.dumps(t, ensure_ascii=False, separators=(",", ":")) for t in out) + "\n]\n")
    print(len(out), "towns")


main()
