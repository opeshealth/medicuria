#!/bin/sh
# Lets every SYNTHETIC staff account read and maintain its OWN staff profile:
#   staff-self-profile.sh <secrets root>
# It adds the HR audience permission staff:self_profile to each staff line of the issuer's personas file. hr-payroll-core resolves the
# record from the token subject on the "me" routes, so the permission reaches nobody else's record; it is outside the "m24:" family, so the
# HR module does not appear in anyone's menu because of it. Accounts that already hold HR permissions keep them. Portal accounts are skipped.
# Safe to run again; account ids are never changed. Restart the issuer afterwards. SYNTHETIC stack only; a real identity provider grants the
# same permission to staff through its own configuration.
set -eu
OUT=$1
PERSONAS="$OUT/issuer/personas.txt"
[ -s "$PERSONAS" ] || { echo "staff self profile: $PERSONAS is missing or empty" >&2; exit 1; }
TMP="$PERSONAS.self.tmp"
if ! awk -F'|' -v OFS='|' -v hr=medicuria-synthetic-hr -v perm=staff:self_profile -v portal=medicuria-synthetic-portal '
  /^#/ || NF==0 { print; next }
  NF!=7 { bad=1; exit }
  { n=split($7,e,";"); found=0; patient=0; out=""
    for(i=1;i<=n;i++){ split(e[i],kv,"=")
      if(kv[1]==portal)patient=1
      if(kv[1]==hr){ found=1; if(index("," kv[2] ",", "," perm ",")==0) e[i]=e[i] (kv[2]=="" ? "" : ",") perm }
      out=out (i>1 ? ";" : "") e[i] }
    if(!patient) $7=(found ? out : out ";" hr "=" perm)
    print }
  END { if(bad) exit 1 }
' "$PERSONAS" > "$TMP"; then
  rm -f "$TMP"; echo "staff self profile: a persona line does not have 7 fields; nothing was changed" >&2; exit 1
fi
[ "$(cut -d'|' -f1-6 "$TMP")" = "$(cut -d'|' -f1-6 "$PERSONAS")" ] || { rm -f "$TMP"; echo "staff self profile: an account would change; nothing was changed" >&2; exit 1; }
# cat keeps the owner and mode of the file the issuer reads.
cat "$TMP" > "$PERSONAS"; rm -f "$TMP"
echo "staff self profile: staff accounts can maintain their own profile"
