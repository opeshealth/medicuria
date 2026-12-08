#!/bin/sh
# Applies init/pilot-roles.catalog to generated secrets: pilot-roles.sh <secrets root> <catalog>. Safe to run again; SYNTHETIC stack only.
# Clinical permissions go into the roster, the others into the issuer's persona entitlements, and operations ones also into ops_grants
# (the full set, because a workforce grant replaces the one before it).
set -eu
OUT=$1; CAT=$2
ROSTER="$OUT/clinical-core/roster.txt"; PERSONAS="$OUT/issuer/personas.txt"; OPS="$OUT/seed/ops_grants.txt"
merge() { printf '%s,%s' "$1" "$2" | tr ',' '\n' | awk 'NF && !seen[$0]++' | paste -sd, -; }
care=$(grep '^clinician|' "$PERSONAS" | cut -d'|' -f3)
care_n=$(grep "^grant\.[0-9]*\.actor=$care\$" "$ROSTER" | cut -d. -f2)
care_patients=$(grep "^grant\.$care_n\.patients=" "$ROSTER" | cut -d= -f2)
grep -v '^#' "$CAT" | while IFS='|' read -r key aud scope extra; do
  [ -n "$key" ] || continue
  line=$(grep "^$key|" "$PERSONAS") || { echo "pilot roles: unknown persona $key" >&2; exit 1; }
  actor=$(printf '%s' "$line" | cut -d'|' -f3)
  if [ "$aud" = clinical ]; then
    n=$(grep "^grant\.[0-9]*\.actor=$actor\$" "$ROSTER" | cut -d. -f2)
    if [ -z "$n" ] && { [ "$scope" = aggregate ] || [ "$scope" = care ]; }; then
      # A persona minted from personas.catalog has no roster grant yet: give it one (no patients; scope "care" takes the clinician's
      # patient list just below) and let it ask for a clinical token.
      n=$(( $(grep -o '^grant\.[0-9]*\.' "$ROSTER" | cut -d. -f2 | sort -n | tail -1) + 1 ))
      tenant=$(grep '^grant\.1\.tenant=' "$ROSTER" | cut -d= -f2); facility=$(grep '^grant\.1\.facility=' "$ROSTER" | cut -d= -f2)
      printf 'grant.%s.actor=%s\ngrant.%s.tenant=%s\ngrant.%s.facility=%s\ngrant.%s.capabilities=\ngrant.%s.patients=\ngrant.%s.facilityActive=true\ngrant.%s.shiftActive=true\ngrant.%s.revoked=false\n' \
        "$n" "$actor" "$n" "$tenant" "$n" "$facility" "$n" "$n" "$n" "$n" "$n" >> "$ROSTER"
    fi
    [ -n "$n" ] || { echo "pilot roles: $key has no roster grant" >&2; exit 1; }
    # A roster grant is only usable when the issuer lets the persona exchange for the clinical audience (else invalid_target).
    if ! printf '%s' "$line" | cut -d'|' -f7 | tr ';' '\n' | grep -q '^medicuria-synthetic-clinical='; then
      grep -v "^$key|" "$PERSONAS" > "$PERSONAS.tmp"; printf '%s;medicuria-synthetic-clinical=\n' "$line" >> "$PERSONAS.tmp"
      cat "$PERSONAS.tmp" > "$PERSONAS"; rm -f "$PERSONAS.tmp"
    fi
    new=$(merge "$(grep "^grant\.$n\.capabilities=" "$ROSTER" | cut -d= -f2)" "$extra")
    sed -i "s|^grant\.$n\.capabilities=.*|grant.$n.capabilities=$new|" "$ROSTER"
    if [ "$scope" = care ] && [ -z "$(grep "^grant\.$n\.patients=" "$ROSTER" | cut -d= -f2)" ]; then
      sed -i "s|^grant\.$n\.patients=.*|grant.$n.patients=$care_patients|" "$ROSTER"
    fi
  else
    full="medicuria-synthetic-$aud"
    ents=$(printf '%s' "$line" | cut -d'|' -f7)
    new=$(merge "$(printf '%s' "$ents" | tr ';' '\n' | grep "^$full=" | cut -d= -f2 || true)" "$extra")
    rest=$(printf '%s' "$ents" | tr ';' '\n' | grep -v "^$full=" | paste -sd';' - || true)
    all="$full=$new"; [ -z "$rest" ] || all="$rest;$all"
    head=$(printf '%s' "$line" | cut -d'|' -f1-6)
    grep -v "^$key|" "$PERSONAS" > "$PERSONAS.tmp"; printf '%s|%s\n' "$head" "$all" >> "$PERSONAS.tmp"
    cat "$PERSONAS.tmp" > "$PERSONAS"; rm -f "$PERSONAS.tmp"
    if [ "$aud" = operations ]; then
      grep -v "^$actor|" "$OPS" > "$OPS.tmp" || true; printf '%s|%s\n' "$actor" "$new" >> "$OPS.tmp"
      cat "$OPS.tmp" > "$OPS"; rm -f "$OPS.tmp"
    fi
  fi
  echo "pilot role applied: $key ($aud)"
done
