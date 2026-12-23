#!/bin/sh
# Consent for care: makes the registration desk's consent (CARE, CARE_TEAM, READ at the privacy service) the one the patient record asks for, and lets
# the emergency intake open its consent follow-up at the privacy service. Changes four things on the secrets volume and only what is missing:
#   clinical-core/m32_policy.txt   one line "<capability>|CARE|CARE_TEAM|READ" for each capability the file names; lines with the old test purpose go;
#   m07-nutrition-delivery/m32_policy.txt   its one line names the same consent (clinical migration V1355 changes the database side: run both, then
#                                  recreate m07-nutrition-delivery), or the kitchen would wait for a consent nobody can record;
#   issuer/service_clients         client medicuria-synthetic-emergency-consent with m32:consent_followup_open and nothing else;
#   clinical-core                  that client's secret file and its actor id in service.env.
# Run by secrets.sh on a new installation. On a running hospital, after privacy-core is deployed and just before the new clinical-core starts (an older
# clinical-core refuses a policy file with two lines for one capability):
#   docker compose ... run --rm --no-deps --entrypoint sh secrets-init /init/care-consent-link.sh
# Prints "care consent link: changed" or "unchanged", never a secret. After "changed": restart oidc-issuer, then recreate clinical-core.
set -eu
umask 077
S=${1:-/secrets}
POLICY="$S/clinical-core/m32_policy.txt"; ENVFILE="$S/clinical-core/service.env"; CLIENTS="$S/issuer/service_clients"; KEY="$S/clinical-core/m32_followups_client_secret"
ID=medicuria-synthetic-emergency-consent
for f in "$POLICY" "$ENVFILE" "$CLIENTS"; do [ -f "$f" ] || { echo "missing $f: run the first set-up of this installation" >&2; exit 1; }; done
STATE=unchanged
# Files are written in place, so their owner and mode stay as they were.
put() { cat "$1" > "$2"; rm -f "$1"; STATE=changed; }
nl() { [ ! -s "$1" ] || [ -z "$(tail -c1 "$1")" ] || echo >> "$1"; }

t=$(mktemp)
grep -v '^[[:space:]]*\(#\|$\)' "$POLICY" | cut -d'|' -f1 | sort -u | while IFS= read -r c; do
  grep -qxF "$c|CARE|CARE_TEAM|READ" "$POLICY" || printf '%s|CARE|CARE_TEAM|READ\n' "$c"
done > "$t"
grep -v '|SYNTHETIC_E2E_CARE|SYNTHETIC_CARE_TEAM|READ$' "$POLICY" >> "$t" || true
if cmp -s "$t" "$POLICY"; then rm -f "$t"; else put "$t" "$POLICY"; fi
KITCHEN="$S/m07-nutrition-delivery/m32_policy.txt"
if [ -f "$KITCHEN" ] && grep -q '|SYNTHETIC_CARE_TEAM|' "$KITCHEN"; then t=$(mktemp); echo 'allergy:feed|CARE|CARE_TEAM|READ' > "$t"; put "$t" "$KITCHEN"; fi

# The client, its secret and its actor belong together: all three are checked against the client line, which is made once.
if ! grep -q "^$ID|" "$CLIENTS"; then
  LINE=$(grep '^medicuria-synthetic-m11-alerts|' "$CLIENTS" | head -n1)
  CELL=$(printf '%s' "$LINE" | cut -d'|' -f4); FACILITY=$(printf '%s' "$LINE" | cut -d'|' -f5)
  [ -n "$CELL" ] && [ -n "$FACILITY" ] || { echo "cell and facility not found" >&2; exit 1; }
  SECRET=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n'); ACTOR=$(cat /proc/sys/kernel/random/uuid)
  [ "${#SECRET}" = 48 ] && [ "${#ACTOR}" = 36 ] || { echo "no random secret could be made" >&2; exit 1; }
  nl "$CLIENTS"
  printf '%s|%s|medicuria-synthetic-privacy|%s|%s|m32:consent_followup_open|%s\n' "$ID" "$SECRET" "$CELL" "$FACILITY" "$ACTOR" >> "$CLIENTS"
  STATE=changed
fi
LINE=$(grep "^$ID|" "$CLIENTS" | head -n1)
SECRET=$(printf '%s' "$LINE" | cut -d'|' -f2); ACTOR=$(printf '%s' "$LINE" | cut -d'|' -f7)
if [ ! -f "$KEY" ] || [ "$(cat "$KEY")" != "$SECRET" ]; then
  printf '%s' "$SECRET" > "$KEY"; chown 10001:10001 "$KEY" 2>/dev/null || true
  STATE=changed
fi
WANT="export MEDICURIA_M32_FOLLOWUPS_SERVICE_ACTOR_ID='$ACTOR'"
if ! grep -qxF "$WANT" "$ENVFILE" || [ "$(grep -c 'MEDICURIA_M32_FOLLOWUPS_SERVICE_ACTOR_ID=' "$ENVFILE")" != 1 ]; then
  t=$(mktemp); grep -v 'MEDICURIA_M32_FOLLOWUPS_SERVICE_ACTOR_ID=' "$ENVFILE" > "$t" || true
  nl "$t"; echo "$WANT" >> "$t"; put "$t" "$ENVFILE"
fi
echo "care consent link: $STATE"
