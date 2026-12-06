#!/bin/sh
# SYNTHETIC-DEMO ONLY. Gives the v4 dataset importer its own issuer clients for three EXISTING billing personas
# (cashier, billingapprover, billing), the same way secrets.sh gives the M37 seed its clients: each client carries that
# persona's own actor id and its catalog permissions, nothing more, so the maker-checker rules are still met by two people.
# Run inside the stack's secrets volume:  docker run --rm -v medicuria-synthetic_secrets:/s -v <this dir>:/imp:ro alpine sh /imp/add-billing-clients.sh
# Idempotent. Writes /s/import/clients.json (mode 600, uid 10001) for import-v4.mjs.
set -eu
S=/s
grep -q '^medicuria-synthetic-import-cashier|' "$S/issuer/service_clients" && { echo "import clients already present"; exit 0; }
row() { grep "^$1|" "$S/issuer/personas.txt" | head -n1; }
CELL=$(row cashier | cut -d'|' -f6); FAC=$(row cashier | cut -d'|' -f5)
[ -n "$CELL" ] && [ -n "$FAC" ] || { echo "cashier persona missing" >&2; exit 1; }
mkdir -p "$S/import"
json="{\"cell\":\"$CELL\",\"facility\":\"$FAC\""
for p in cashier billingapprover billing; do
  L=$(row "$p"); [ -n "$L" ] || { echo "persona $p missing" >&2; exit 1; }
  SUB=$(echo "$L" | cut -d'|' -f3); PERMS=$(echo "$L" | cut -d'|' -f7 | cut -d= -f2)
  SEC=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  printf 'medicuria-synthetic-import-%s|%s|medicuria-synthetic-operations|%s|%s|%s|%s\n' "$p" "$SEC" "$CELL" "$FAC" "$PERMS" "$SUB" >> "$S/issuer/service_clients"
  json="$json,\"$p\":{\"client\":\"medicuria-synthetic-import-$p\",\"secret\":\"$SEC\",\"actor\":\"$SUB\"}"
done
echo "$json}" > "$S/import/clients.json"
cp "$S/m37-seed/ca.pem" "$S/import/ca.pem"
chown -R 10001:10001 "$S/import"; chmod 700 "$S/import"; chmod 600 "$S/import/clients.json"
echo "added 3 import clients for cashier, billingapprover, billing"
