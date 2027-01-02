#!/bin/sh
# One PostgreSQL node of the failover set. Patroni starts PostgreSQL, keeps the standby a live copy of the leader, and promotes the standby by
# itself when the leader stops answering. A returning former leader rejoins as the standby (pg_rewind); it never takes writes back on its own.
# Timings and the allowed lag are the values under bootstrap.dcs; change them on a running set with "patronictl edit-config".
set -eu
PW=$(cat /run/medicuria/postgres_password)
REPL=$(printf '%s:replication' "$PW" | sha256sum | cut -c1-48)
# Reading the state needs no login; changing the configuration or forcing a switch needs this password (held by reliability-core only).
API=$(cat /run/medicuria/failover-api-password)
umask 077
cat > /tmp/patroni.yml <<EOF
scope: medicuria
name: $NODE
restapi:
  listen: 0.0.0.0:8008
  connect_address: $NODE:8008
  authentication: { username: medicuria, password: "$API" }
etcd3:
  hosts: pg-witness:2379
bootstrap:
  dcs:
    ttl: ${FAILOVER_TTL_SECONDS:-30}
    loop_wait: 10
    retry_timeout: 10
    maximum_lag_on_failover: ${FAILOVER_MAX_LAG_BYTES:-1048576}
    synchronous_mode: ${FAILOVER_SYNCHRONOUS:-true}
    postgresql:
      use_pg_rewind: true
      parameters:
        ssl: "on"
        ssl_cert_file: /run/medicuria/server.crt
        ssl_key_file: /run/medicuria/server.key
        wal_level: replica
        hot_standby: "on"
        wal_log_hints: "on"
        max_connections: ${MEDICURIA_PG_MAX_CONNECTIONS:-200}
  initdb:
    - encoding: UTF8
    - data-checksums
postgresql:
  listen: 0.0.0.0:5432
  connect_address: $NODE:5432
  data_dir: /var/lib/postgresql/node
  bin_dir: /usr/lib/postgresql/18/bin
  # Local parameters apply at every start (bootstrap.dcs values only at first bootstrap). Install values; see REQUIRED_INPUTS.md.
  parameters:
    shared_buffers: "${MEDICURIA_PG_SHARED_BUFFERS:-1GB}"
    effective_cache_size: "${MEDICURIA_PG_EFFECTIVE_CACHE_SIZE:-3GB}"
    work_mem: "${MEDICURIA_PG_WORK_MEM:-8MB}"
    maintenance_work_mem: "${MEDICURIA_PG_MAINTENANCE_WORK_MEM:-256MB}"
    random_page_cost: "${MEDICURIA_PG_RANDOM_PAGE_COST:-1.1}"
    effective_io_concurrency: "${MEDICURIA_PG_EFFECTIVE_IO_CONCURRENCY:-200}"
    wal_buffers: "${MEDICURIA_PG_WAL_BUFFERS:-16MB}"
    checkpoint_completion_target: "0.9"
    shared_preload_libraries: pg_stat_statements
    pg_stat_statements.track: top
    track_io_timing: "on"
    log_min_duration_statement: "${MEDICURIA_PG_LOG_MIN_DURATION_MS:-500}"
    # No patient data in the server log. A slow statement is logged without its values, and a refused row without the line that prints its content.
    log_parameter_max_length: "0"
    log_parameter_max_length_on_error: "0"
    log_error_verbosity: terse
  authentication:
    superuser: { username: postgres, password: "$PW" }
    replication: { username: replicator, password: "$REPL" }
    rewind: { username: postgres, password: "$PW" }
  pg_hba:
    - local all all trust
    - host replication replicator all scram-sha-256
    - host all all all scram-sha-256
EOF
exec patroni /tmp/patroni.yml
