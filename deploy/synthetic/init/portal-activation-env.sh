#!/bin/sh
# Writes <secrets root>/seed/portal-activation.env: the subjects of the two portal staff personas that check and open the demo patient's portal
# account (init/activate-demo-portal.sh). Run by secrets.sh on a new stack and by refresh-personas.sh on an existing one. Safe to run again. SYNTHETIC only.
set -eu
OUT=$1
sub() { grep "^$1|" "$OUT/issuer/personas.txt" | head -n1 | cut -d'|' -f3; }
V=$(sub portalverifier); A=$(sub portalactivator)
[ -n "$V" ] && [ -n "$A" ] || { echo "portal activation: portalverifier or portalactivator is missing from personas.catalog" >&2; exit 1; }
printf 'PORTALVERIFIER=%s\nPORTALACTIVATOR=%s\n' "$V" "$A" > "$OUT/seed/portal-activation.env"
# The seed container runs as the postgres user (uid 999).
chown 999:999 "$OUT/seed/portal-activation.env" 2>/dev/null || true
