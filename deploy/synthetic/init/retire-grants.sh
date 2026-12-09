#!/bin/sh
# Withdraws retired permissions from generated secrets: retire-grants.sh <secrets root> <catalog>. Safe to run again; SYNTHETIC stack only.
# For each "persona|audience|permission" line it removes that one permission from the persona's issuer entitlements for the audience,
# from its clinical roster grant (clinical audience) and from the operations grant files (operations audience). It never removes a
# persona, never changes a subject, and leaves every other permission as it was. A source that still grants a retired permission is
# refused, so a retirement cannot be undone by the next refresh without anyone noticing.
set -eu
OUT=$1; CAT=$2; INIT=$(dirname "$CAT")
ROSTER="$OUT/clinical-core/roster.txt"; PERSONAS="$OUT/issuer/personas.txt"; OPS="$OUT/seed/ops_grants.txt"; OPSROSTER="$OUT/seed/ops_roster.txt"
drop() { printf '%s' "$1" | tr ',' '\n' | awk -v p="$2" 'NF && $0 != p' | paste -sd, -; }
has() { printf '%s' "$1" | tr ',' '\n' | grep -qxF "$2"; }
rc=0
grep -v '^#' "$CAT" | { while IFS='|' read -r key aud perm; do
  [ -n "$key" ] || continue
  # The same permission must not still be granted to this persona by a catalogue.
  for src in personas.catalog pilot-roles.catalog; do
    [ -f "$INIT/$src" ] || continue
    if [ "$src" = personas.catalog ]; then cur=$(grep -v '^#' "$INIT/$src" | awk -F'|' -v k="$key" -v a="$aud" '$2==k && $4==a {print $5}' | paste -sd, -)
    else cur=$(grep -v '^#' "$INIT/$src" | awk -F'|' -v k="$key" -v a="$aud" '$1==k && $2==a {print $4}' | paste -sd, -); fi
    if has "$cur" "$perm"; then echo "retired grants: $src still grants $perm to $key ($aud)" >&2; exit 1; fi
  done
  line=$(grep "^$key|" "$PERSONAS") || continue
  actor=$(printf '%s' "$line" | cut -d'|' -f3)
  full="medicuria-synthetic-$aud"; changed=0
  ents=$(printf '%s' "$line" | cut -d'|' -f7)
  old=$(printf '%s' "$ents" | tr ';' '\n' | grep "^$full=" | cut -d= -f2 || true)
  if has "$old" "$perm"; then
    new=$(drop "$old" "$perm")
    all=$(printf '%s' "$ents" | tr ';' '\n' | awk -v f="$full" -v n="$new" 'index($0, f "=")==1 {print f "=" n; next} {print}' | paste -sd';' -)
    head=$(printf '%s' "$line" | cut -d'|' -f1-6)
    awk -F'|' -v k="$key" -v r="$head|$all" '$1==k {print r; next} {print}' "$PERSONAS" > "$PERSONAS.tmp"; cat "$PERSONAS.tmp" > "$PERSONAS"; rm -f "$PERSONAS.tmp"
    changed=1
  fi
  if [ "$aud" = clinical ] && [ -f "$ROSTER" ]; then
    n=$(grep "^grant\.[0-9]*\.actor=$actor\$" "$ROSTER" | cut -d. -f2 || true)
    if [ -n "$n" ]; then
      old=$(grep "^grant\.$n\.capabilities=" "$ROSTER" | cut -d= -f2)
      if has "$old" "$perm"; then sed -i "s|^grant\.$n\.capabilities=.*|grant.$n.capabilities=$(drop "$old" "$perm")|" "$ROSTER"; changed=1; fi
    fi
  fi
  if [ "$aud" = operations ]; then
    if [ -f "$OPS" ]; then
      old=$(awk -F'|' -v a="$actor" '$1==a {print $2}' "$OPS" | tail -1)
      if has "$old" "$perm"; then
        awk -F'|' -v a="$actor" -v n="$(drop "$old" "$perm")" '$1==a {print a "|" n; next} {print}' "$OPS" > "$OPS.tmp"; cat "$OPS.tmp" > "$OPS"; rm -f "$OPS.tmp"; changed=1
      fi
    fi
    if [ -f "$OPSROSTER" ]; then
      old=$(awk -v a="$actor" '$1==a {print $2}' "$OPSROSTER" | tail -1)
      if has "$old" "$perm"; then
        awk -v a="$actor" -v n="$(drop "$old" "$perm")" '$1==a {print a " " n; next} {print}' "$OPSROSTER" > "$OPSROSTER.tmp"; cat "$OPSROSTER.tmp" > "$OPSROSTER"; rm -f "$OPSROSTER.tmp"; changed=1
      fi
    fi
  fi
  [ "$changed" = 0 ] || echo "retired grant withdrawn: $key $perm ($aud)"
done; }
