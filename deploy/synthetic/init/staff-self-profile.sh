#!/bin/sh
# Lets every SYNTHETIC staff account use its OWN HR self-service:
#   staff-self-profile.sh <secrets root>
# It adds the HR audience self-service permissions below to each staff line of the issuer's personas file:
#   staff:self_profile      read and maintain the account's own staff profile (hr-payroll-core "me" routes);
#   m24:self_gate_scan      scan itself in and out at the hospital gate (staff app, Attendance);
#   m24:self_workday_read   read its own workday (staff app, Attendance).
# hr-payroll-core resolves the employee from the token subject on these routes, so they reach nobody else's record. They are self-service only:
# no approve, manage, record or read-others permission is granted here. The web shell does not open the HR module because of them
# (staff:self_profile is outside the "m24:" family and m24:self_* is ignored by apps/web/lib/app-shell/module-status.mjs).
# Accounts that already hold HR permissions keep them. Patient portal accounts (portal audience without any m18: staff permission) are
# skipped; the M18 portal staff are staff and are included.
# Safe to run again; account ids are never changed. Restart the issuer afterwards. SYNTHETIC stack only; a real identity provider grants the
# same permissions to staff through its own configuration (docs/deployment/MOBILE_APPS_LIVE_CONFIGURATION.md).
set -eu
OUT=$1
SELF_PERMS=staff:self_profile,m24:self_gate_scan,m24:self_workday_read
PERSONAS="$OUT/issuer/personas.txt"
[ -s "$PERSONAS" ] || { echo "staff self profile: $PERSONAS is missing or empty" >&2; exit 1; }
TMP="$PERSONAS.self.tmp"
if ! awk -F'|' -v OFS='|' -v hr=medicuria-synthetic-hr -v perms="$SELF_PERMS" -v portal=medicuria-synthetic-portal '
  BEGIN { np=split(perms,want,",") }
  /^#/ || NF==0 { print; next }
  NF!=7 { bad=1; exit }
  { n=split($7,e,";"); found=0; patient=0; out=""
    for(i=1;i<=n;i++){ split(e[i],kv,"=")
      if(kv[1]==portal && index("," kv[2], ",m18:")==0)patient=1
      if(kv[1]==hr){ found=1; have=substr(e[i],length(hr)+2)
        for(j=1;j<=np;j++) if(index("," have ",", "," want[j] ",")==0) have=have (have=="" ? "" : ",") want[j]
        e[i]=hr "=" have }
      out=out (i>1 ? ";" : "") e[i] }
    if(!patient) $7=(found ? out : out ";" hr "=" perms)
    print }
  END { if(bad) exit 1 }
' "$PERSONAS" > "$TMP"; then
  rm -f "$TMP"; echo "staff self profile: a persona line does not have 7 fields; nothing was changed" >&2; exit 1
fi
[ "$(cut -d'|' -f1-6 "$TMP")" = "$(cut -d'|' -f1-6 "$PERSONAS")" ] || { rm -f "$TMP"; echo "staff self profile: an account would change; nothing was changed" >&2; exit 1; }
# cat keeps the owner and mode of the file the issuer reads.
cat "$TMP" > "$PERSONAS"; rm -f "$TMP"
echo "staff self profile: staff accounts can maintain their own profile, scan themselves in and read their own workday"
