#!/bin/sh
# Lets the HR service reach staff sign-in: ends the sign-in of a person who leaves and links the account of a new employee (LeavingWorker,
# AccountLinkWorker). One secret, two copies on the secrets volume; it is made once, kept on every later run and never printed.
# Run by staff-signin-init.sh, and alone on a running hospital, where it touches nothing else (no persona, login name, database or other secret):
#   docker compose ... run --rm --no-deps --entrypoint sh staff-signin-init /init/hr-signin-link.sh
# Prints "hr sign-in link: changed" or "unchanged". After "changed", recreate staff-signin first, then hr-payroll-core: both read it at start.
set -eu
S=${1:-/secrets}
A="$S/staff-signin/service.env"; B="$S/hr-payroll-core/service.env"
[ -f "$A" ] || { echo "no settings of staff-signin: run staff-signin-init.sh first" >&2; exit 1; }
STATE=unchanged
SECRET=$(sed -n "s/^export MEDICURIA_SIGNIN_LEAVING_SECRET='\([0-9A-Za-z]*\)'$/\1/p" "$A" | tail -1)
if [ "${#SECRET}" -lt 32 ]; then
  SECRET=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  [ "${#SECRET}" = 48 ] || { echo "no random secret could be made" >&2; exit 1; }
  t=$(mktemp); grep -v 'MEDICURIA_SIGNIN_LEAVING_SECRET=' "$A" > "$t" || true
  echo "export MEDICURIA_SIGNIN_LEAVING_SECRET='$SECRET'" >> "$t"
  cat "$t" > "$A"; rm -f "$t"   # written in place: owner and mode stay as they were
  STATE=changed
fi
if [ -f "$B" ]; then
  LINE="export MEDICURIA_HR_SIGNIN_ORIGIN='http://staff-signin:8095' MEDICURIA_HR_SIGNIN_LEAVING_SECRET='$SECRET'"
  if ! grep -qxF "$LINE" "$B" || [ "$(grep -c 'MEDICURIA_HR_SIGNIN_' "$B")" != 1 ]; then
    t=$(mktemp); grep -v 'MEDICURIA_HR_SIGNIN_' "$B" > "$t" || true
    echo "$LINE" >> "$t"
    cat "$t" > "$B"; rm -f "$t"
    STATE=changed
  fi
else
  echo "no settings of hr-payroll-core: the sign-in of a person who leaves must be closed by hand" >&2
fi
echo "hr sign-in link: $STATE"
