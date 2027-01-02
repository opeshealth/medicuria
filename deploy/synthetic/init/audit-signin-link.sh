#!/bin/sh
# Lets the audit service ask staff sign-in whether anybody holds the jobs picked to review the audit record, and leave a copy of that pick there
# (audit-core ReviewHolders, staff-signin AuditPickController). The secret opens that one address and nothing else; it is made once on the server, kept on
# every later run and never printed.
# Run by staff-signin-init.sh, and alone on a running hospital, where it touches nothing else:
#   docker compose ... run --rm --no-deps --entrypoint sh staff-signin-init /init/audit-signin-link.sh
# Prints "audit sign-in link: changed" or "unchanged". After "changed", recreate staff-signin first, then audit-core: both read it at start.
set -eu
S=${1:-/secrets}
A="$S/staff-signin/service.env"; B="$S/audit-core/service.env"
[ -f "$A" ] || { echo "no settings of staff-signin: run staff-signin-init.sh first" >&2; exit 1; }
STATE=unchanged
SECRET=$(sed -n "s/^export MEDICURIA_SIGNIN_AUDIT_SECRET='\([0-9A-Za-z]*\)'$/\1/p" "$A" | tail -1)
if [ "${#SECRET}" -lt 32 ]; then
  SECRET=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  [ "${#SECRET}" = 48 ] || { echo "no random secret could be made" >&2; exit 1; }
  t=$(mktemp); grep -v 'MEDICURIA_SIGNIN_AUDIT_SECRET=' "$A" > "$t" || true
  echo "export MEDICURIA_SIGNIN_AUDIT_SECRET='$SECRET'" >> "$t"
  cat "$t" > "$A"; rm -f "$t"   # written in place: owner and mode stay as they were
  STATE=changed
fi
if [ -f "$B" ]; then
  LINE="export MEDICURIA_AUDIT_SIGNIN_ORIGIN='http://staff-signin:8095' MEDICURIA_AUDIT_SIGNIN_SECRET='$SECRET'"
  if ! grep -qxF "$LINE" "$B" || [ "$(grep -c 'MEDICURIA_AUDIT_SIGNIN_' "$B")" != 1 ]; then
    t=$(mktemp); grep -v 'MEDICURIA_AUDIT_SIGNIN_' "$B" > "$t" || true
    echo "$LINE" >> "$t"
    cat "$t" > "$B"; rm -f "$t"
    STATE=changed
  fi
else
  echo "no settings of audit-core: a pick of jobs for the review of the audit record will be refused" >&2
fi
echo "audit sign-in link: $STATE"
