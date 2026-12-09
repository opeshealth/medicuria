#!/bin/sh
# Moves an EXISTING synthetic stack's sign-in service to the address in MEDICURIA_SYNTHETIC_ISSUER (for example https://app.medicuria.com/oidc),
# the same address a new stack gets from secrets.sh. Every setting in the secrets volume that names the old address is rewritten, and the TLS
# edge gets the stack CA it needs to serve the issuer under the web host. No key, password or certificate changes. Idempotent.
# Run in the secrets-init container (entrypoint sh, the variable set), then recreate every service with the same variable. SYNTHETIC stack only.
set -eu
OUT=/secrets
[ -f "$OUT/.done" ] || { echo "no generated secrets in this volume" >&2; exit 1; }
NEW=${MEDICURIA_SYNTHETIC_ISSUER:?set MEDICURIA_SYNTHETIC_ISSUER}
printf '%s' "$NEW" | grep -Eq '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{2,5})?(/[A-Za-z0-9._~-]+)*$' || { echo 'MEDICURIA_SYNTHETIC_ISSUER is not an https address without a trailing slash' >&2; exit 1; }
OLD=$(cat "$OUT/issuer/issuer_url")
[ -f "$OUT/tls-edge/ca.pem" ] || { cp "$OUT/web/ca.pem" "$OUT/tls-edge/ca.pem"; chown 1000:1000 "$OUT/tls-edge/ca.pem"; echo "edge CA added"; }
[ "$OLD" = "$NEW" ] && { echo "issuer already $NEW"; exit 0; }
# The old address followed by anything but more host characters: "https://oidc-synthetic.test/token" moves, "https://oidc-synthetic.test2" would not.
old_re=$(printf '%s' "$OLD" | sed 's/[.[\*^$/]/\\&/g')
new_re=$(printf '%s' "$NEW" | sed 's/[&/\]/\\&/g')
grep -rlI -F "$OLD" "$OUT" | while read -r f; do
  sed -i "s/${old_re}\([^A-Za-z0-9.-]\|\$\)/${new_re}\1/g" "$f"
  echo "moved: ${f#$OUT/}"
done
[ "$(cat "$OUT/issuer/issuer_url")" = "$NEW" ] || { echo "issuer_url was not moved" >&2; exit 1; }
if grep -rlI -F "$OLD" "$OUT" | grep -q .; then echo "the old address is still named in:" >&2; grep -rlI -F "$OLD" "$OUT" >&2; exit 1; fi
echo "issuer moved: $OLD -> $NEW"
