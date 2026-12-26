#!/usr/bin/env bash
# A throwaway Postgres on this computer, with the app's tables and made-up data. Never touches the live database.
#   test/db.sh start            make it (or start it again) on port 5544
#   test/db.sh fresh NAME       empty database NAME with every file in db/ up to and including $UPTO (default: all)
#   test/db.sh stop
set -euo pipefail
BIN=${PGBIN:-/usr/lib/postgresql/16/bin}; DIR=${PGTEST:-/tmp/travel-pg}; PORT=5544
HERE=$(cd "$(dirname "$0")/.." && pwd)
as() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
psqlx() { "$BIN/psql" -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PORT -U postgres "$@"; }
case "${1:-}" in
  start)
    if [ ! -d "$DIR/data" ]; then
      mkdir -p "$DIR"; [ "$(id -u)" = 0 ] && chown postgres "$DIR"
      as "$BIN/initdb" -D "$DIR/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
    fi
    as "$BIN/pg_ctl" -D "$DIR/data" status >/dev/null || as "$BIN/pg_ctl" -D "$DIR/data" -w -l "$DIR/log" -o "-p $PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=$DIR" start >/dev/null
    psqlx -d postgres -tc "select 1 from pg_roles where rolname = 'travel_app'" | grep -q 1 || psqlx -d postgres -c "create role travel_app login; alter role travel_app set search_path = travel; alter role travel_app set statement_timeout = '30s'"
    ;;
  fresh)
    DB=$2; psqlx -d postgres -c "set client_min_messages = error" -c "drop database if exists $DB with (force)" -c "create database $DB"
    for f in "$HERE"/db/[0-9]*.sql; do
      n=$(basename "$f"); [[ "${n%%_*}" > "${UPTO:-9999}" ]] && break
      # The live database gave the app's role these rights by hand.
      [[ $n = 0025* ]] && psqlx -d "$DB" -c "grant usage on schema travel to travel_app; grant select, insert, update, delete on all tables in schema travel to travel_app; grant usage, select on all sequences in schema travel to travel_app"
      psqlx -d "$DB" -c "set client_min_messages = error" -f "$f" >/dev/null
    done ;;
  psql) shift; psqlx "$@" ;;
  stop) as "$BIN/pg_ctl" -D "$DIR/data" -w stop >/dev/null ;;
  *) echo "start | fresh NAME | psql ... | stop"; exit 1 ;;
esac
