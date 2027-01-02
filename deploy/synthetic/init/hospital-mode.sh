#!/usr/bin/env bash
# The keys and settings files of the secrets volume, for hospital mode (docs/spec/09-operations.md, "Hospital mode"). Run in the secrets-init container:
#   bash /init/hospital-mode.sh mode      prints "hospital" or "test"; changes nothing
#   bash /init/hospital-mode.sh to        from test mode to hospital mode; safe to run again, also after it was cut short
#   bash /init/hospital-mode.sh back      to test mode again
#   bash /init/hospital-mode.sh refresh   hospital mode only: writes the list of services again after a release changed the service logins
# What "to" does:
#   - a new signing key for sign-in, in issuer/signing.pk8 and nowhere else. The former key and the copy of the probes are gone, so a session or a token
#     that was signed with it is refused.
#   - the key of the patient data moves from clinical-core/service.env to a file of its own, clinical-core/data-key.b64. Its bytes and its id stay:
#     other bytes would close every record for ever.
#   - MEDICURIA_TEST_* in clinical-core/service.env are called MEDICURIA_HOSPITAL_*.
#   - clinical-core/service-roster.txt: the service logins only. What people may do comes from their jobs.
# It prints no secret. Nothing is taken away before its replacement was written and read back.
set -euo pipefail
umask 077
S=${MEDICURIA_SECRETS_DIR:-/secrets}
ENVF="$S/clinical-core/service.env"; KEYF="$S/clinical-core/data-key.b64"; ROSTER="$S/clinical-core/service-roster.txt"; KEPT="$S/issuer/demo_personas.test-mode"
TEST_KID=synthetic-test-issuer-1
die() { echo "FAILED: $*" >&2; exit 1; }
[ -s "$ENVF" ] && [ -s "$S/issuer/jwk_kid" ] || die "this secrets volume is not complete"

mode() { case "$(cat "$S/issuer/jwk_kid")" in hospital-issuer-*) echo hospital ;; *) echo test ;; esac; }
owner() { chown 10001:10001 "$1" 2>/dev/null || [ "$(id -u)" != 0 ] || die "cannot give $1 to the services"; }
# write <file> <mode>: stdin into a new file beside it, then the name changes in one step.
write() { cat > "$1.new"; owner "$1.new"; chmod "$2" "$1.new"; mv -f -- "$1.new" "$1"; }
value() { sed -n "s/^export $1='\(.*\)'\$/\1/p" "$ENVF" | tail -n 1; }
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
modulus() { # <pk8>: n of the public key as a JWK writes it
  local hex; hex=$(openssl pkey -inform DER -in "$1" -pubout -outform DER | openssl rsa -pubin -inform DER -noout -modulus); hex=${hex#Modulus=}
  [ "${#hex}" -ge 512 ] || die "the signing key cannot be read"
  printf '%b' "$(sed 's/../\\x&/g' <<<"$hex")" | b64url
}
# new_key <kid>: the signing key, its public half for the issuer and for clinical-core.
new_key() {
  local n thumb
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -outform DER -out "$S/issuer/signing.pk8.new" 2>/dev/null
  n=$(modulus "$S/issuer/signing.pk8.new")
  thumb=$(printf '{"e":"AQAB","kty":"RSA","n":"%s"}' "$n" | openssl dgst -sha256 -binary | b64url)
  owner "$S/issuer/signing.pk8.new"; chmod 400 "$S/issuer/signing.pk8.new"
  mv -f -- "$S/issuer/signing.pk8.new" "$S/issuer/signing.pk8"
  printf '%s' "$n" | write "$S/issuer/jwk_n" 400
  N=$n THUMB=$thumb KID=$1
}
# One line of service.env is replaced, or added when it was not there.
put() { # <name> <value>
  { grep -v "^export $1=" "$ENVF" || true; printf "export %s='%s'\n" "$1" "$2"; } | write "$ENVF" 400
}
drop() { { grep -v "^export $1=" "$ENVF" || true; } | write "$ENVF" 400; }
key_ok() { [ "$(openssl base64 -d -A <<<"$1" 2>/dev/null | wc -c | tr -d ' ')" = 32 ]; }
# The service logins that the clinical service knows: those of the issuer's list with its audience and an account of their own. Never a person.
service_roster() {
  local aud; aud=$(cat "$S/issuer/clinical_audience")
  { echo "schema=medicuria.service-roster.v1"
    awk -v aud="$aud" -F'|' '
      FNR==NR { if($3==aud && $7!="" && $1 !~ /-seed-/){ n=$1; sub(/^medicuria-synthetic-/,"",n); name[$7]=n } next }
      { sub(/\r$/,"") }
      match($0,/^grant\.[0-9]+\./) { g=substr($0,7,RLENGTH-7); rest=substr($0,RLENGTH+1); eq=index(rest,"="); k=substr(rest,1,eq-1); v=substr(rest,eq+1)
        if(!(g in seen)){seen[g]=1; order[++c]=g} val[g,k]=v }
      END { for(i=1;i<=c;i++){ g=order[i]; if(!(val[g,"actor"] in name) || val[g,"revoked"]=="true") continue; m++
          printf "grant.%d.service=%s\n",m,name[val[g,"actor"]]
          split("actor tenant facility capabilities facilityActive shiftActive revoked",f," ")
          for(j=1;j<=7;j++) printf "grant.%d.%s=%s\n",m,f[j],val[g,f[j]]
          printf "grant.%d.patients=\n",m } }' "$S/issuer/service_clients" "$S/clinical-core/roster.txt"
  } > "$ROSTER.try"
  grep -q '^grant\.1\.actor=' "$ROSTER.try" || { rm -f "$ROSTER.try"; die "no service login of the clinical service was found; run init/round3-links.sh first"; }
  write "$ROSTER" 400 < "$ROSTER.try"; rm -f "$ROSTER.try"
}

to_hospital() {
  local key held
  key=$(value MEDICURIA_TEST_DATA_KEY_B64); held=$(cat "$KEYF" 2>/dev/null || true)
  # 1. the data key, first into its file, then out of the settings
  [ -n "$key$held" ] || die "the key of the patient data was not found; nothing was changed"
  if [ -n "$key" ]; then
    key_ok "$key" || die "the key of the patient data is not 32 bytes; nothing was changed"
    [ -z "$held" ] || [ "$held" = "$key" ] || die "two different keys of the patient data are here; nothing was changed. Ask for help before going on"
    printf '%s\n' "$key" | write "$KEYF" 400
    [ "$(cat "$KEYF")" = "$key" ] || die "the key of the patient data could not be read back; the settings still hold it"
  fi
  service_roster
  # 2. the names, then the key leaves the settings
  sed 's/MEDICURIA_TEST_/MEDICURIA_HOSPITAL_/g' "$ENVF" | write "$ENVF" 400
  put MEDICURIA_HOSPITAL_DATA_KEY_FILE /run/medicuria/data-key.b64
  drop MEDICURIA_HOSPITAL_DATA_KEY_B64
  # 3. the signing key, unless an earlier run finished this step
  if [ "$(mode)" != hospital ] || [ "$(value MEDICURIA_HOSPITAL_ISSUER_KID)" != "$(cat "$S/issuer/jwk_kid")" ] ||
     [ "$(modulus "$S/issuer/signing.pk8")" != "$(value MEDICURIA_HOSPITAL_ISSUER_JWK_N)" ]; then
    [ -f "$KEPT" ] || { cat "$S/issuer/demo_personas" 2>/dev/null || true; } | write "$KEPT" 400
    new_key "hospital-issuer-$(openssl rand -hex 6)"
    put MEDICURIA_HOSPITAL_ISSUER_JWK_N "$N"; put MEDICURIA_HOSPITAL_ISSUER_JWK_THUMBPRINT "$THUMB"; put MEDICURIA_HOSPITAL_ISSUER_KID "$KID"
    printf '%s' "$KID" | write "$S/issuer/jwk_kid" 400
  fi
  rm -f -- "$S/probe/signing.pk8"
  printf 0 | write "$S/issuer/demo_personas" 400
  check
  echo "hospital mode: new signing key, data key in its own file (same bytes), $(grep -c '\.service=' "$ROSTER") service logins"
}
check() {
  local names copies
  [ "$(mode)" = hospital ] || die "the signing key is the one of test mode"
  names=$(grep -oE 'MEDICURIA_(([A-Z0-9_]+_)?(TEST|SYNTHETIC|DEMO|E2E)(_[A-Z0-9_]+)?)=' "$ENVF" | sort -u | tr '\n' ' ' || true)
  [ -z "$names" ] || die "settings of test mode are still in clinical-core/service.env: $names"
  key_ok "$(cat "$KEYF" 2>/dev/null || true)" || die "the file with the key of the patient data is not right"
  ! grep -q DATA_KEY_B64 "$ENVF" || die "the key of the patient data is still in clinical-core/service.env"
  copies=$(find "$S" -type f ! -path "$S/issuer/signing.pk8" -size "$(wc -c < "$S/issuer/signing.pk8" | tr -d ' ')c" -exec cmp -s {} "$S/issuer/signing.pk8" \; -print)
  [ -z "$copies" ] || die "there is a second copy of the signing key: $copies"
  grep -q '^grant\.1\.service=' "$ROSTER" || die "the list of services is missing"
}
to_test() {
  local key
  key=$(cat "$KEYF" 2>/dev/null || true); [ -n "$key" ] || key=$(value MEDICURIA_TEST_DATA_KEY_B64)
  key_ok "$key" || die "the key of the patient data was not found; nothing was changed"
  sed 's/MEDICURIA_HOSPITAL_/MEDICURIA_TEST_/g' "$ENVF" | write "$ENVF" 400
  put MEDICURIA_TEST_DATA_KEY_B64 "$key"; drop MEDICURIA_TEST_DATA_KEY_FILE
  [ "$(value MEDICURIA_TEST_DATA_KEY_B64)" = "$key" ] || die "the key of the patient data could not be read back; its file is kept"
  if [ "$(mode)" = hospital ] || [ ! -f "$S/probe/signing.pk8" ] || [ "$(modulus "$S/issuer/signing.pk8")" != "$(value MEDICURIA_TEST_ISSUER_JWK_N)" ]; then
    new_key "$TEST_KID"
    put MEDICURIA_TEST_ISSUER_JWK_N "$N"; put MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT "$THUMB"
    mkdir -p "$S/probe"; write "$S/probe/signing.pk8" 400 < "$S/issuer/signing.pk8"
    printf '%s' "$KID" | write "$S/issuer/jwk_kid" 400
  fi
  drop MEDICURIA_TEST_ISSUER_KID
  if [ -f "$KEPT" ]; then write "$S/issuer/demo_personas" 400 < "$KEPT"; rm -f -- "$KEPT"; fi
  rm -f -- "$KEYF" "$ROSTER"
  echo "test mode: a new signing key, the data key in the settings again (same bytes)"
}
case "${1:-}" in
  mode) mode ;;
  to) to_hospital ;;
  back) to_test ;;
  refresh) [ "$(mode)" = hospital ] || die "this installation is not in hospital mode"; service_roster; check; echo "list of services written" ;;
  *) sed -n '2,7p' "$0"; exit 2 ;;
esac
