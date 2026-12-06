#!/bin/sh
# SYNTHETIC test stack only. Gives clinical-core the service identities it needs to read its peers, as production does:
#   M08 formulary and rule content from M30 (clinical-content-core), asked from the issuer with a client secret;
#   M12 appointment reads from M02 (scheduling-core), read from a token directory;
#   M10 published shift roster from M24 (hr-payroll-core), read from a token directory.
# Each is a separate issuer client with only its own permissions, random per stack, never committed. The two directory tokens are renewed from the
# issuer by the clinical-peer-tokens worker (e2e/peer-tokens.mjs), which holds the secrets in its own volume subpath.
# Usage: clinical-peers.sh [secrets-root]   (default /secrets). Idempotent. Run by secrets.sh on a new stack, or by hand on an existing one:
#   docker run --rm -v <project>_secrets:/secrets -v <repo>/deploy/synthetic/init:/init:ro alpine sh /init/clinical-peers.sh /secrets
# then restart oidc-issuer (it reads service_clients at start), create clinical-peer-tokens and recreate clinical-core.
set -eu
umask 077
OUT=${1:-/secrets}
[ -f "$OUT/clinical-peer-tokens/clients.json" ] && { echo "clinical peers already configured"; exit 0; }
[ -f "$OUT/issuer/service_clients" ] && [ -f "$OUT/clinical-core/service.env" ] || { echo "no synthetic secrets in $OUT" >&2; exit 1; }
hex() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
uuid() { cat /proc/sys/kernel/random/uuid; }
LINE=$(grep '^medicuria-synthetic-m11-alerts|' "$OUT/issuer/service_clients" | head -n1)
CELL=$(printf '%s' "$LINE" | cut -d'|' -f4); FACILITY=$(printf '%s' "$LINE" | cut -d'|' -f5)
[ -n "$CELL" ] && [ -n "$FACILITY" ] || { echo "cell and facility not found" >&2; exit 1; }
ISSUER=$(cat "$OUT/issuer/issuer_url")
CONTENT=$(uuid); CONTENT_SECRET=$(hex); SCHED=$(uuid); SCHED_SECRET=$(hex); ROSTER=$(uuid); ROSTER_SECRET=$(hex)
[ -z "$(tail -c1 "$OUT/issuer/service_clients")" ] || echo >> "$OUT/issuer/service_clients"
{
  printf 'medicuria-synthetic-m08-content|%s|medicuria-synthetic-content|%s|%s|m30:activation_read,m30:formulary_read,m30:package_read,m30:terminology_read|%s\n' "$CONTENT_SECRET" "$CELL" "$FACILITY" "$CONTENT"
  printf 'medicuria-synthetic-m12-scheduling|%s|medicuria-synthetic-scheduling|%s|%s|m02:read,m02:read_patient|%s\n' "$SCHED_SECRET" "$CELL" "$FACILITY" "$SCHED"
  printf 'medicuria-synthetic-m10-roster|%s|medicuria-synthetic-hr|%s|%s|m24:shift_authority_read|%s\n' "$ROSTER_SECRET" "$CELL" "$FACILITY" "$ROSTER"
} >> "$OUT/issuer/service_clients"
printf '%s' "$CONTENT_SECRET" > "$OUT/clinical-core/m08_content_client_secret"
[ -z "$(tail -c1 "$OUT/clinical-core/service.env")" ] || echo >> "$OUT/clinical-core/service.env"
printf "export MEDICURIA_M08_CONTENT_SERVICE_ACTOR_ID='%s' MEDICURIA_M12_SCHEDULING_SERVICE_ACTOR_ID='%s' MEDICURIA_M10_ROSTER_SERVICE_ACTOR_ID='%s'\n" "$CONTENT" "$SCHED" "$ROSTER" >> "$OUT/clinical-core/service.env"
chown 10001:10001 "$OUT/clinical-core/m08_content_client_secret" "$OUT/clinical-core/service.env" 2>/dev/null || true
# The renewer runs as uid 0 with every capability dropped, so everything it reads is owned by root. It needs the stack's CA to reach the issuer.
mkdir -p "$OUT/clinical-peer-tokens"
cp "$OUT/m37-roster-token/ca.pem" "$OUT/clinical-peer-tokens/ca.pem"
printf '{"issuer":"%s","facility":"%s","targets":[{"dir":"m12-scheduling","client":"medicuria-synthetic-m12-scheduling","secret":"%s","audience":"medicuria-synthetic-scheduling"},{"dir":"m10-roster","client":"medicuria-synthetic-m10-roster","secret":"%s","audience":"medicuria-synthetic-hr"}]}\n' \
  "$ISSUER" "$FACILITY" "$SCHED_SECRET" "$ROSTER_SECRET" > "$OUT/clinical-peer-tokens/clients.json"
chown -R 0:0 "$OUT/clinical-peer-tokens"
echo "clinical peers configured (issuer must be restarted to read the new clients)"
