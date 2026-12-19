#!/bin/sh
# SYNTHETIC-DEMO ONLY. Gives the v4 dataset importer its own issuer clients for four EXISTING personas, the same way secrets.sh
# gives the M37 seed its clients: each client carries that persona's own actor id and its own operations permissions, nothing more.
#   orgeditor        billing configuration maker (m19:config: currencies, accounts, tariffs, tender types), an administrator job
#   billingapprover  approves that configuration (m19:config_approve), a different person, so maker-checker still holds
#   cashier          charges, issues invoices and takes payment
#   billing          drafts invoices
# Run inside the stack's secrets volume:  docker run --rm -v medicuria-synthetic_secrets:/s -v <this dir>:/imp:ro alpine sh /imp/add-billing-clients.sh
# then restart oidc-issuer (it reads service_clients at start). Idempotent: every run replaces the importer's own clients (fresh secrets)
# and rewrites /s/import/clients.json (mode 600, uid 10001) for import-v4.mjs; no other client is touched.
set -eu
S=/s
SC="$S/issuer/service_clients"; P="$S/issuer/personas.txt"
AUD=medicuria-synthetic-operations
row() { grep "^$1|" "$P" | head -n1; }
# The operations permissions only: field 7 may hold several "audience=perms" entries joined by ';' (pilot roles add some).
opsperms() { echo "$1" | cut -d'|' -f7 | tr ';' '\n' | grep "^$AUD=" | head -n1 | cut -d= -f2; }
CELL=$(row cashier | cut -d'|' -f6); FAC=$(row cashier | cut -d'|' -f5)
[ -n "$CELL" ] && [ -n "$FAC" ] || { echo "cashier persona missing" >&2; exit 1; }
need() { case ",$2," in *",$3,"*) ;; *) echo "persona $1 lacks $3 (pilot roles applied?)" >&2; exit 1;; esac; }
mkdir -p "$S/import"
grep -v '^medicuria-synthetic-import-' "$SC" > "$SC.tmp" || true
json="{\"cell\":\"$CELL\",\"facility\":\"$FAC\""
for p in orgeditor billingapprover cashier billing; do
  L=$(row "$p"); [ -n "$L" ] || { echo "persona $p missing" >&2; exit 1; }
  SUB=$(echo "$L" | cut -d'|' -f3); PERMS=$(opsperms "$L")
  [ -n "$PERMS" ] || { echo "persona $p has no $AUD permissions" >&2; exit 1; }
  case $p in orgeditor) need $p "$PERMS" m19:config;; billingapprover) need $p "$PERMS" m19:config_approve;; cashier) need $p "$PERMS" m19:cashier;; esac
  SEC=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  printf 'medicuria-synthetic-import-%s|%s|%s|%s|%s|%s|%s\n' "$p" "$SEC" "$AUD" "$CELL" "$FAC" "$PERMS" "$SUB" >> "$SC.tmp"
  json="$json,\"$p\":{\"client\":\"medicuria-synthetic-import-$p\",\"secret\":\"$SEC\",\"actor\":\"$SUB\"}"
done
cat "$SC.tmp" > "$SC"; rm -f "$SC.tmp"
echo "$json}" > "$S/import/clients.json"
cp "$S/m37-seed/ca.pem" "$S/import/ca.pem"
chown -R 10001:10001 "$S/import"; chmod 700 "$S/import"; chmod 600 "$S/import/clients.json"
echo "import clients written: orgeditor (config maker), billingapprover, cashier, billing; restart oidc-issuer"
