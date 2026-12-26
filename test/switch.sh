#!/usr/bin/env bash
# Practise going live and the way back, on throwaway databases (test/db.sh): not one row may be lost or changed, and the way back
# must give exactly the tables of before. Leaves database "mig" in the state between the two steps (0025 without 0026), which is
# the one the old app has to work with for a moment.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PGBIN:-/usr/lib/postgresql/16/bin}; OUT=${1:-/tmp/switch}; mkdir -p "$OUT"
sql() { test/db.sh psql -d mig "$@"; }
tables() { "$BIN/pg_dump" -h 127.0.0.1 -p 5544 -U postgres -s -n travel "$1" | grep -v '^\\\(un\)\?restrict\|^--\|^$'; }
# Every row of every table of before, without the owner. One change is meant: the finished tips of the first rider, an admin, become approved.
rows() { for t in $(sql -Atc "select tablename from pg_tables where schemaname = 'travel' and tablename not in ('riders','sessions','links','tries','usage') order by 1"); do sql -Atc "select '$t ' || ((case when '$t' = 'tips' then to_jsonb(x) - 'status' - 'approved_at' else to_jsonb(x) end - 'rider_id')::text) from travel.$t x order by 1"; done; }
test/db.sh start; UPTO=0024b test/db.sh fresh old & UPTO=0026 test/db.sh fresh mig; wait
node -e 'Promise.all([import("postgres"), import("./test/seed.mjs")]).then(async ([p, s]) => { const q = p.default("postgres://postgres@127.0.0.1:5544/mig"); await s.seed(q, 1, 1000, "JJ"); await q.end(); })'
sql -c "grant usage on schema travel to travel_app"
sql -f db/undo/0026_riders_lock.sql -f db/undo/0025_riders.sql >/dev/null
sql -c "grant select, insert, update, delete on all tables in schema travel to travel_app; grant usage, select on all sequences in schema travel to travel_app"
test/db.sh psql -d old -c "grant usage on schema travel to travel_app; grant select, insert, update, delete on all tables in schema travel to travel_app; grant usage, select on all sequences in schema travel to travel_app"
norm() { tables "$1" | tr -s ' ' | sed 's/,$//' | sort; }
diff <(norm old) <(norm mig) > "$OUT/tables.diff" && echo "way back: the tables are exactly those of before" || { echo "way back: DIFFERENT tables"; cat "$OUT/tables.diff"; exit 1; }
rows > "$OUT/0"
sql -f db/0025_riders.sql >/dev/null; rows > "$OUT/1"; cmp "$OUT/0" "$OUT/1" && echo "step 1: all $(wc -l < "$OUT/0") rows unchanged"
sql -f db/0026_riders_lock.sql >/dev/null; rows > "$OUT/2"; cmp "$OUT/0" "$OUT/2" && echo "step 2: all rows unchanged"
echo "rows without the first rider as owner: $(for t in $(sql -Atc "select table_name from information_schema.columns where table_schema='travel' and column_name='rider_id' and table_name not in ('sessions','links','usage')"); do sql -Atc "select count(*) from travel.$t where rider_id is distinct from travel.first_rider()"; done | paste -sd+ | bc)"
sql -f db/undo/0026_riders_lock.sql -f db/undo/0025_riders.sql >/dev/null; rows > "$OUT/3"; cmp "$OUT/0" "$OUT/3" && echo "way back: all rows unchanged"
sql -f db/0025_riders.sql >/dev/null; echo "again step 1: done"
