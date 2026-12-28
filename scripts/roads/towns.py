"""
Makes src/data/towns.json: where Africa south of the equator is built up, for the riding time on a mostly tar or mostly gravel road
(src/lib/towns.ts). The map data has a speed limit for less than half of the roads, but it does have the streets: in South Africa, where a
limit is known, roads other than motorways are mostly signed 60 where there are this many streets, and 80 to 120 elsewhere.

    pip install pyarrow numpy
    python scripts/roads/towns.py [RELEASE]

Source: Overture Maps, theme transportation (OpenStreetMap data, ODbL), as in build.py. RELEASE is a folder such as 2026-12-16.0; without it the
newest one on S3 is used.

The file: `cells` is the numbers of the built-up squares (row from the south * columns + column from the west), as the differences between
them, in varints, deflated, base64.
"""
import base64
import json
import os
import sys
import time
import zlib
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq

BUCKET = "overturemaps-us-west-2/release"
WEST, SOUTH, EAST, NORTH = 8, -35, 51, 0
PER_DEGREE = 100  # squares of about a km
STREETS = 3  # km of residential street per square km
SIDES = ("xmin", "xmax", "ymin", "ymax")
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "src", "data", "towns.json")


def main():
    store = fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"), request_timeout=60, connect_timeout=10)
    release = sys.argv[1] if len(sys.argv) > 1 else max(f.base_name for f in store.get_file_info(fs.FileSelector(BUCKET)) if f.base_name[:2] == "20")

    def groups(path):
        meta = pq.ParquetFile(store.open_input_file(path)).metadata
        col = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
        for r in range(meta.num_row_groups):
            s = {c: meta.row_group(r).column(col[f"bbox.{c}"]).statistics for c in SIDES}
            if s["xmax"].max > WEST and s["xmin"].min < EAST and s["ymax"].max > SOUTH and s["ymin"].min < NORTH:
                yield path, r

    def streets(job):
        path, r = job
        for tries in range(4):
            try:
                t = pq.ParquetFile(store.open_input_file(path), pre_buffer=True).read_row_group(r, columns=["class", "bbox"])
                break
            except OSError:
                if tries == 3:
                    raise
                time.sleep(2**tries)
        box = t.filter(pc.equal(t["class"], "residential"))["bbox"].combine_chunks()
        return np.array([pc.struct_field(box, c).to_numpy(zero_copy_only=False) for c in SIDES], dtype=np.float64)

    files = [f.path for f in store.get_file_info(fs.FileSelector(f"{BUCKET}/{release}/theme=transportation/type=segment"))]
    with ThreadPoolExecutor(16) as pool:
        jobs = [j for js in pool.map(lambda f: list(groups(f)), files) for j in js]
        w, e, s, n = np.concatenate(list(pool.map(streets, jobs)), axis=1)
    x, y = (w + e) / 2, (s + n) / 2
    # A street is about as long as its box is from corner to corner. A very long one is not in one square, and not in a town.
    km = np.minimum(np.hypot((e - w) * np.cos(np.radians(y)), n - s) * 111.2, 2)
    inside = (x >= WEST) & (x < EAST) & (y >= SOUTH) & (y < NORTH)
    cols, rows = (EAST - WEST) * PER_DEGREE, (NORTH - SOUTH) * PER_DEGREE
    cell = ((y - SOUTH) * PER_DEGREE).astype(int) * cols + ((x - WEST) * PER_DEGREE).astype(int)
    total = np.bincount(cell[inside], km[inside], rows * cols).reshape(rows, cols)
    area = (111.2 / PER_DEGREE) ** 2 * np.cos(np.radians((np.arange(rows) + 0.5) / PER_DEGREE + SOUTH))[:, None]
    cells = np.flatnonzero(total / area >= STREETS)
    out = bytearray()
    for v in np.diff(cells, prepend=0).tolist():
        while v > 127:
            out.append(v & 127 | 128)
            v >>= 7
        out.append(v)
    text = base64.b64encode(zlib.compress(bytes(out), 9)).decode()
    with open(OUT, "w") as f:
        json.dump({"release": release, "area": [WEST, SOUTH, EAST, NORTH], "perDegree": PER_DEGREE, "cells": text}, f, separators=(",", ":"))
        f.write("\n")
    print(release, len(cells), "squares,", round(os.path.getsize(OUT) / 1e3), "kB")


main()
