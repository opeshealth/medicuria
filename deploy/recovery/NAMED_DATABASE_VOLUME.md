# Moving the database to a named volume

**Status: written on 12 December 2026, not yet run on any stack.** Run it first on the local demo, then on the live server in a maintenance window. Every step has a check; if a check fails, stop and use the "Going back" section. Nothing in this procedure deletes data.

## Why

`deploy/synthetic/compose.yaml` gives the `postgres` service no data volume. Docker therefore keeps the database in a nameless ("anonymous") volume that belongs to the container. Two ordinary commands lose it:

- `docker compose down` followed by `up` removes the container and starts a new one with a **new, empty** nameless volume. The old data is still on disk under a 64-character name, but the stack no longer uses it.
- `docker compose down -v` deletes it.

A named volume (`medicuria-synthetic_pgdata`) survives `down` and is easy to find, copy and back up. `deploy/synthetic/compose.pgdata.yaml` adds it.

## Which path is right

The data path is **`/var/lib/postgresql`**, not `/var/lib/postgresql/data`.

- The stack runs `postgres:18.6`. From version 18 the official image declares `VOLUME /var/lib/postgresql` and writes its data to `/var/lib/postgresql/18/docker`. Version 17 and older used `/var/lib/postgresql/data`.
- The live server confirms it: its nameless volume is mounted at `/var/lib/postgresql`.
- `compose.ha.yaml` mounts the failover nodes' named volumes at the same path.

A named volume mounted at `/var/lib/postgresql/data` would stay empty while the data went to a nameless volume again. Step 1 checks the path on the stack in front of you before anything is changed.

## Never do this

Do not add `compose.pgdata.yaml` (or `MEDICURIA_SYNTHETIC_PGDATA=1`) to a stack that already holds data without moving the data first. The new volume starts empty, so the database would start empty. The start scripts refuse this; a command typed by hand does not.

## Before you start

- A maintenance window. The hospital cannot use the system for the duration (expect 10 to 30 minutes for the copy route).
- Free disk space of at least twice the size of the database (`docker system df -v` shows the volume sizes).
- Last night's backup set with a `verified:` line in `medicuria-backup.log`, copied off the server, and the backup passphrase at hand.
- A shell in `deploy/synthetic` of the release that is running, with the same `MEDICURIA_SYNTHETIC_*` settings the stack was started with (compose reads them for every command). On Windows (Git Bash) first run `export MSYS_NO_PATHCONV=1`, and choose a work folder outside the repository instead of `/opt/medicuria`.

Set these once in that shell. `DC` must name every compose file the stack was started with (the live server uses five):

```bash
P=medicuria-synthetic
DC=(docker compose -f compose.yaml -f compose.e2e.yaml -f compose.live.yaml -f compose.staff-signin.yaml -f compose.identity.yaml)
WORK=/opt/medicuria/pgdata-move-$(date -u +%Y%m%dT%H%M%SZ); mkdir -p "$WORK"; chmod 700 "$WORK"
PG=$(docker ps -q --filter label=com.docker.compose.project=$P --filter label=com.docker.compose.service=postgres)
IMAGE=$(docker inspect -f '{{.Image}}' "$PG")
echo "postgres container: $PG   image: $IMAGE   work folder: $WORK"
```

Check: `PG` and `IMAGE` are not empty.

## Route A (preferred): copy the files while the database is stopped

A file copy of a cleanly stopped PostgreSQL, into the same image, is an exact copy: same roles, passwords, settings and data. It is faster than a dump and restore and cannot change anything inside the database.

### 1. Check where the data is

```bash
docker exec "$PG" psql -X -U postgres -Atc 'SHOW data_directory'
OLD=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql"}}{{.Name}}{{end}}{{end}}' "$PG")
echo "old volume: $OLD"; echo "$OLD" >"$WORK/old-volume-name.txt"
docker volume inspect ${P}_pgdata >/dev/null 2>&1 && echo "STOP: ${P}_pgdata already exists"
```

Check: the first line prints `/var/lib/postgresql/18/docker`; `OLD` is a 64-character name; no STOP line. If the data directory is somewhere else, or `OLD` is empty, stop here: this stack is not laid out as this procedure assumes.

### 2. Stop everything that writes

```bash
docker ps -q --filter label=com.docker.compose.project=$P | grep -v "^$PG" >"$WORK/stopped-containers.txt"
xargs -r docker stop <"$WORK/stopped-containers.txt"
docker exec "$PG" psql -X -U postgres -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname IS NOT NULL AND pid <> pg_backend_pid()"
```

Check: the count is `0`. Only the database is running now.

### 3. Count every row, and take a full dump as the fallback

```bash
COUNTS="SELECT schemaname||'.'||tablename||' '||(xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1"
count_all() { for db in $(docker exec "$1" psql -X -U postgres -Atc "SELECT datname FROM pg_database WHERE NOT datistemplate ORDER BY 1"); do echo "== $db"; docker exec "$1" psql -X -U postgres -d "$db" -Atc "$COUNTS"; done; }
count_all "$PG" >"$WORK/rows-before.txt"; wc -l "$WORK/rows-before.txt"
docker exec "$PG" pg_dumpall -U postgres | gzip >"$WORK/all.sql.gz"; echo "dump exit: ${PIPESTATUS[0]}"
gzip -t "$WORK/all.sql.gz" && ls -l "$WORK/all.sql.gz"; chmod 600 "$WORK/all.sql.gz"
echo "databases in the dump: $(gunzip -c "$WORK/all.sql.gz" | grep -c '^\\connect ')   databases counted: $(grep -c '^== ' "$WORK/rows-before.txt")"
```

Check: `dump exit: 0`; `gzip -t` prints nothing; the dump is megabytes, not bytes; the dump holds at least as many `\connect` lines as databases were counted. The dump holds password hashes: it stays in `$WORK`, readable by root only.

### 4. Stop the database cleanly and protect the old volume

```bash
docker stop -t 120 "$PG"; docker logs --tail 5 "$PG" 2>&1 | grep 'database system is shut down'
docker create --name medicuria-pgdata-old-holder -v "$OLD":/old:ro "$IMAGE" true
```

Check: the "shut down" line is printed. The holder container never runs; while it exists Docker refuses to delete the old volume (`down -v`, `docker rm -v` and `docker volume prune` all leave a volume that a container still uses).

### 5. Create the named volume and copy

```bash
docker volume create --label com.docker.compose.project=$P --label com.docker.compose.volume=pgdata ${P}_pgdata
docker run --rm --network none --user 0:0 -v "$OLD":/from:ro -v ${P}_pgdata:/to "$IMAGE" sh -c 'cp -a /from/. /to/ && sync'; echo "copy exit: $?"
```

Check: `copy exit: 0`. The old volume is mounted read-only: the copy cannot change it.

### 6. Prove the copy is identical

```bash
docker run --rm --network none --user 0:0 -v "$OLD":/a:ro -v ${P}_pgdata:/b:ro "$IMAGE" sh -c 'diff -r /a /b && echo IDENTICAL; ls -ldn /a /b /a/18/docker /b/18/docker'
```

Check: `IDENTICAL` is printed, and the owner numbers and permissions of `/a` and `/b`, and of the two `18/docker` folders, are the same. If not: go to "Going back, before step 7".

### 7. Start the database on the named volume

```bash
docker rm "$PG"                      # the container only. No -v. Its data volume is held by the holder container.
"${DC[@]}" -f compose.pgdata.yaml up -d --no-deps postgres
NEW=$(docker ps -q --filter label=com.docker.compose.project=$P --filter label=com.docker.compose.service=postgres)
docker inspect -f '{{range .Mounts}}{{.Destination}} <- {{.Name}}{{"\n"}}{{end}}' "$NEW"
until docker exec "$NEW" pg_isready -U postgres; do sleep 2; done
```

Check: the mount list shows `/var/lib/postgresql <- medicuria-synthetic_pgdata`. If it shows any other name for that path, stop: go to "Going back, after step 7".

### 8. Count every row again

```bash
count_all "$NEW" >"$WORK/rows-after.txt"
diff "$WORK/rows-before.txt" "$WORK/rows-after.txt" && echo "ROW COUNTS MATCH"
```

Check: `ROW COUNTS MATCH`. Any difference: go to "Going back, after step 7".

### 9. Start the services again

```bash
xargs -r docker start <"$WORK/stopped-containers.txt"
bash ./readiness.sh
```

Check: readiness passes; sign in; open a patient registered before the move; register a test patient and find it again.

### 10. From now on

- `up.sh`, `e2e/up-e2e.sh` and `upgrade.sh` see the volume and add `compose.pgdata.yaml` by themselves.
- Every compose command typed by hand, and the site's own deploy scripts (`/opt/medicuria/live-*.sh`), must name it too: add `-f compose.pgdata.yaml` after the other files. A command without it that recreates the `postgres` container would start an empty database beside the real one. The data would still be safe in `medicuria-synthetic_pgdata`; run the command again with the file to get it back.
- Keep the old volume, the holder container and `$WORK` until a nightly backup taken after the move has passed `restore-drill.sh`, and for at least seven days. Removing them afterwards is the owner's decision, not part of this procedure.

## Route B (fallback): dump and restore

Use it when route A cannot be used: the copy is not identical twice in a row, the database moves to another machine or processor type, or the PostgreSQL major version changes. It takes longer, and it rebuilds the database from SQL instead of copying it.

1. Steps 1 to 4 of route A (check, stop writers, count, dump, stop the database, protect the old volume).
2. Start an empty database on the named volume. Compose creates the volume; PostgreSQL sets itself up with the same administrator password from the secrets volume:
   ```bash
   docker rm "$PG"
   "${DC[@]}" -f compose.pgdata.yaml up -d --no-deps postgres
   NEW=$(docker ps -q --filter label=com.docker.compose.project=$P --filter label=com.docker.compose.service=postgres)
   until docker exec "$NEW" pg_isready -U postgres; do sleep 2; done
   ```
3. Restore the dump. It recreates every role with its password, every database, and all data:
   ```bash
   gunzip -c "$WORK/all.sql.gz" | docker exec -i "$NEW" psql -X -U postgres -d postgres >"$WORK/restore.log" 2>&1
   grep ERROR "$WORK/restore.log" | grep -v 'role "postgres" already exists'
   ```
   Check: the second command prints nothing.
4. Steps 8 to 10 of route A (count again, compare, start the services).

## Going back

**Before step 7** (the old container still exists, nothing uses the new volume): start it again and the stack is exactly as it was.

```bash
docker start "$PG"; xargs -r docker start <"$WORK/stopped-containers.txt"
```

The half-filled `medicuria-synthetic_pgdata` may stay; while it exists the start scripts add `compose.pgdata.yaml`, so do not run `up.sh` or `e2e/up-e2e.sh` until the move has been redone or the owner has decided what to do with that volume. `upgrade.sh` does not touch the database container and stays safe.

**After step 7** (the old container is gone, the old volume is intact and held): run the database on the old volume again through a small extra file that names it. Write `compose.pgold.yaml` beside the other compose files, with the name from `$WORK/old-volume-name.txt`:

```yaml
services:
  postgres:
    volumes:
      - { type: volume, source: pgold, target: /var/lib/postgresql }
volumes:
  pgold: { external: true, name: "<the 64-character name>" }
```

```bash
docker stop "$NEW" && docker rm "$NEW"          # the container only; pgdata is a named volume and stays
"${DC[@]}" -f compose.pgold.yaml up -d --no-deps postgres
xargs -r docker start <"$WORK/stopped-containers.txt"
```

Then find out why the check failed before trying again. In every case the three copies remain: the old volume, the new volume and `$WORK/all.sql.gz`.

## A new stack

A stack started for the first time needs no move: start it with `MEDICURIA_SYNTHETIC_PGDATA=1` and its database is in `medicuria-synthetic_pgdata` from the first minute.

## What this does not change

The failover set (`compose.ha.yaml`) already keeps `pg-a` and `pg-b` in named volumes; this file is not used with it. The secrets volume, the backup archive volume and the settings of every service stay as they are.
