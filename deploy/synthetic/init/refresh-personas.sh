#!/bin/sh
# Refreshes the personas of an EXISTING synthetic stack after init/personas.catalog or init/pilot-roles.catalog change: mints the
# personas the volume does not have yet (same rule as secrets.sh), then re-applies the pilot role catalog. Never regenerates a secret,
# never changes an existing persona's subject. SYNTHETIC stack only. Restart oidc-issuer and clinical-core afterwards.
set -eu
OUT=/secrets
[ -f "$OUT/.done" ] || { echo "no generated secrets in this volume" >&2; exit 1; }
base=$(grep '^clinician|' "$OUT/issuer/personas.txt")
TENANT=$(printf '%s' "$base" | cut -d'|' -f4); FACILITY=$(printf '%s' "$base" | cut -d'|' -f5); CELL=$(printf '%s' "$base" | cut -d'|' -f6)
grep -v '^#' /init/personas.catalog | while IFS='|' read -r module key label audience perms; do
  [ -n "$key" ] && [ "$audience" != existing ] || continue
  grep -q "^$key|" "$OUT/issuer/personas.txt" && continue
  sub=$(cat /proc/sys/kernel/random/uuid)
  printf '%s|%s|%s|%s|%s|%s|medicuria-synthetic-%s=%s\n' "$key" "$label" "$sub" "$TENANT" "$FACILITY" "$CELL" "$audience" "$perms" >> "$OUT/issuer/personas.txt"
  if [ "$audience" = operations ]; then printf '%s %s\n' "$sub" "$perms" >> "$OUT/seed/ops_roster.txt"; fi
  echo "persona minted: $key ($audience)"
done
# The names staff read (field 2) follow the catalogue: an installation made before 22 December 2026 still carries the old ones. Only the name changes;
# key, subject, scope and permissions stay as they are. The file is written in place, so its owner and mode stay too.
awk -F'|' -v OFS='|' 'NR==FNR{if($0!~/^#/&&$2!=""&&$3!="")name[$2]=$3;next} $0!~/^#/&&($1 in name){$2=name[$1]} {print}' /init/personas.catalog "$OUT/issuer/personas.txt" > "$OUT/issuer/personas.names.tmp"
[ "$(cut -d'|' -f1,3- "$OUT/issuer/personas.names.tmp")" = "$(cut -d'|' -f1,3- "$OUT/issuer/personas.txt")" ] || { rm -f "$OUT/issuer/personas.names.tmp"; echo "persona names: something other than a name would change; nothing was changed" >&2; exit 1; }
cat "$OUT/issuer/personas.names.tmp" > "$OUT/issuer/personas.txt"; rm -f "$OUT/issuer/personas.names.tmp"
# Staff self-service on the HR audience (own profile, own gate scan, own workday), also for the personas just minted. Idempotent.
sh /init/staff-self-profile.sh "$OUT"
# The staff app's public client exchanges for HR as well as offline sync (Attendance); a volume made before that gets the audience added once.
if [ -f "$OUT/issuer/mobile_clients" ]; then sed -i '/^medicuria-synthetic-staff-mobile|/{/medicuria-synthetic-hr/!s/$/,medicuria-synthetic-hr/}' "$OUT/issuer/mobile_clients"; fi
# 2026-12-09: the mobile apps moved to the owner's com.medicuria.<app> IDs; an existing stack keeps its clients, so move their redirects too.
if [ -f "$OUT/issuer/mobile_clients" ]; then sed -i 's#|org\.medicuria\.\(staff\|patient\)://oauth/callback|#|com.medicuria.\1://oauth/callback|#' "$OUT/issuer/mobile_clients"; fi
sh /init/pilot-roles.sh "$OUT" /init/pilot-roles.catalog
# Additions above never take anything away: withdraw the permissions the catalogues no longer grant (retired-grants.catalog).
sh /init/retire-grants.sh "$OUT" /init/retired-grants.catalog
# The hospital jobs as accounts (docs/specs/SPEC-job-roles.md): each is rebuilt from its member accounts as they now are.
sh /init/job-accounts.sh "$OUT" /init/job-accounts.catalog
# Demo only: sign-ins for hospital titles without a job account of their own. Does nothing without MEDICURIA_SYNTHETIC_DEMO_TITLES=1 (never on live).
sh /init/demo-titles.sh "$OUT" /init/demo-titles.catalog
# The portal staff who check and open the demo patient's portal account (then run init/activate-demo-portal.sh in the seed container).
sh /init/portal-activation-env.sh "$OUT"
# The staff phone app reaches the services through the web mobile gateway. Last, so job accounts built above get it too.
sh /init/mobile-gateway.sh "$OUT" "$(cat "$OUT/issuer/issuer_url")"
# Round 2 and 3 service links; adds only what this volume lacks, after the job accounts it routes reminders to.
sh /init/round3-links.sh "$OUT"
