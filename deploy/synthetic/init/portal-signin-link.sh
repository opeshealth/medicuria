#!/bin/sh
# Lets the patient portal ask staff sign-in which modules are switched off (GET /internal/modules-off, portal-core PortalModuleSwitch), so that a hospital
# without the portal closes it for patients too. The secret opens that one list and nothing else. It is made once on the server, kept on every later run
# and never printed.
# Run by staff-signin-init.sh, and alone on a running hospital, where it touches nothing else:
#   docker compose ... run --rm --no-deps --entrypoint sh staff-signin-init /init/portal-signin-link.sh
# Prints "portal sign-in link: changed" or "unchanged". After "changed", recreate staff-signin, which reads it at start; the portal reads it at every question.
set -eu
S=${1:-/secrets}
A="$S/staff-signin/service.env"; B="$S/portal-core/signin_modules_secret"
[ -f "$A" ] || { echo "no settings of staff-signin: run staff-signin-init.sh first" >&2; exit 1; }
STATE=unchanged
SECRET=$(sed -n "s/^export MEDICURIA_SIGNIN_MODULES_READ_SECRET='\([0-9A-Za-z]*\)'$/\1/p" "$A" | tail -1)
if [ "${#SECRET}" -lt 32 ]; then
  SECRET=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  [ "${#SECRET}" = 48 ] || { echo "no random secret could be made" >&2; exit 1; }
  t=$(mktemp); grep -v 'MEDICURIA_SIGNIN_MODULES_READ_SECRET=' "$A" > "$t" || true
  echo "export MEDICURIA_SIGNIN_MODULES_READ_SECRET='$SECRET'" >> "$t"
  cat "$t" > "$A"; rm -f "$t"   # written in place: owner and mode stay as they were
  STATE=changed
fi
if [ -d "$S/portal-core" ]; then
  if [ "$(cat "$B" 2>/dev/null || true)" != "$SECRET" ]; then
    # Written aside and renamed: a portal that is asking right now never reads half a secret.
    t="$B.new"; rm -f "$t"; (umask 077; printf '%s' "$SECRET" > "$t")
    chmod 400 "$t"; [ "$(id -u)" != 0 ] || chown 10001:10001 "$t"
    mv -f "$t" "$B"
    STATE=changed
  fi
else
  echo "no settings of portal-core: the portal does not follow the switch of its module" >&2
fi
echo "portal sign-in link: $STATE"
