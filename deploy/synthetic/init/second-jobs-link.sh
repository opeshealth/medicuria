#!/bin/sh
# Lets the health programmes, clinical content and offline work ask staff sign-in whether anybody holds the jobs picked for the second person (JobHolders in each
# service, staff-signin JobHeldController). The secret opens that one yes-or-no question and nothing else; it is made once on the server, kept on every later run
# and never printed.
# Run by staff-signin-init.sh, and alone on a running hospital, where it touches nothing else:
#   docker compose ... run --rm --no-deps --entrypoint sh staff-signin-init /init/second-jobs-link.sh
# Prints "second jobs link: changed" or "unchanged". After "changed", recreate staff-signin first, then the three services: all read it at start.
set -eu
S=${1:-/secrets}
A="$S/staff-signin/service.env"
[ -f "$A" ] || { echo "no settings of staff-signin: run staff-signin-init.sh first" >&2; exit 1; }
STATE=unchanged
SECRET=$(sed -n "s/^export MEDICURIA_SIGNIN_JOB_HELD_SECRET='\([0-9A-Za-z]*\)'$/\1/p" "$A" | tail -1)
if [ "${#SECRET}" -lt 32 ]; then
  SECRET=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  [ "${#SECRET}" = 48 ] || { echo "no random secret could be made" >&2; exit 1; }
  t=$(mktemp); grep -v 'MEDICURIA_SIGNIN_JOB_HELD_SECRET=' "$A" > "$t" || true
  echo "export MEDICURIA_SIGNIN_JOB_HELD_SECRET='$SECRET'" >> "$t"
  cat "$t" > "$A"; rm -f "$t"   # written in place: owner and mode stay as they were
  STATE=changed
fi
for one in programmes-core:PROGRAMMES clinical-content-core:CONTENT offline-sync-core:OFFLINE; do
  B="$S/${one%%:*}/service.env"; N="MEDICURIA_${one##*:}_SIGNIN_"
  if [ ! -f "$B" ]; then echo "no settings of ${one%%:*}: a pick of jobs for the second person will be refused there" >&2; continue; fi
  LINE="export ${N}ORIGIN='http://staff-signin:8095' ${N}SECRET='$SECRET'"
  if ! grep -qxF "$LINE" "$B" || [ "$(grep -c "$N" "$B")" != 1 ]; then
    t=$(mktemp); grep -v "$N" "$B" > "$t" || true
    echo "$LINE" >> "$t"
    cat "$t" > "$B"; rm -f "$t"
    STATE=changed
  fi
done
echo "second jobs link: $STATE"
