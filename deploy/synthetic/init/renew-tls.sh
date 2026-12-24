#!/bin/sh
# Renews the certificates of an installed stack and changes nothing else: no password, signing key or patient-data key is touched.
# Runs inside the clinical-core image as root with the secrets volume on /secrets; started by ../renew-certificates.sh.
#   renew-tls.sh check   says when each certificate ends (default)
#   renew-tls.sh apply   makes a new certificate authority and new certificates with the same names, and puts them in place
# Everything is made and checked in a temporary folder first. The old files are kept in /secrets/.tls-before-<stamp>; when a step fails while
# the new files are put in place, the old ones are put back. Existing files are written over, so their owner and mode stay the same.
set -eu
umask 077
ROOT=${MEDICURIA_TLS_ROOT:-/secrets}
MODE=${1:-check}
DAYS=${MEDICURIA_SYNTHETIC_CERT_DAYS:-825}
case "$DAYS" in ''|*[!0-9]*) echo 'MEDICURIA_SYNTHETIC_CERT_DAYS must be a whole number of days' >&2; exit 2 ;; esac
[ -f "$ROOT/web/ca.pem" ] && [ -f "$ROOT/tls-edge/tls.p12" ] && [ -f "$ROOT/issuer/tls.p12" ] || { echo "no installed certificates under $ROOT" >&2; exit 2; }
WORK=$(mktemp -d)
trap 'rm -rf -- "$WORK"' EXIT

# keystore folder and alias -> its certificate as PEM on stdout
cert_of() { keytool -exportcert -rfc -alias "$2" -keystore "$ROOT/$1/tls.p12" -storepass:file "$ROOT/$1/tls.pass" 2>/dev/null; }
end_of() { openssl x509 -noout -enddate | cut -d= -f2; }
report() {
  echo "certificate authority: $(end_of < "$ROOT/web/ca.pem")"
  echo "sign-in service:       $(cert_of issuer server | end_of)"
  echo "web and service edge:  $(cert_of tls-edge edge | end_of)"
  [ ! -f "$ROOT/db/server.crt" ] || echo "database:              $(end_of < "$ROOT/db/server.crt")"
}
case "$MODE" in
  check) report; exit 0 ;;
  apply) ;;
  *) echo 'use: renew-tls.sh check|apply' >&2; exit 2 ;;
esac

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
NEW="$WORK/new"; mkdir -p "$NEW"
: > "$WORK/list"
stage() { mkdir -p "$NEW/$(dirname "$1")"; printf '%s\n' "$1" >> "$WORK/list"; }
od -An -N32 -tx1 /dev/urandom | tr -d ' \n' > "$WORK/ca.pass"
keytool -genkeypair -alias ca -keyalg RSA -keysize 3072 -validity "$DAYS" -dname "CN=Medicuria stack CA $STAMP" -ext bc:c -ext ku=keyCertSign,cRLSign \
  -keystore "$WORK/ca.p12" -storetype PKCS12 -storepass:file "$WORK/ca.pass" >/dev/null 2>&1
keytool -exportcert -alias ca -keystore "$WORK/ca.p12" -storepass:file "$WORK/ca.pass" -rfc -file "$WORK/ca.pem" >/dev/null 2>&1
# old certificate (PEM) and request -> new certificate for the same names
sign() {
  names=$(openssl x509 -noout -ext subjectAltName -in "$1" | tail -n 1 | tr -d ' ' | sed 's/DNS:/dns:/g; s/IPAddress:/ip:/g')
  [ -n "$names" ] || { echo "the present certificate has no names: $1" >&2; exit 1; }
  keytool -gencert -alias ca -keystore "$WORK/ca.p12" -storepass:file "$WORK/ca.pass" -validity "$DAYS" -rfc -ext "san=$names" -ext eku=serverAuth \
    -infile "$2" -outfile "$3" >/dev/null 2>&1
  openssl verify -CAfile "$WORK/ca.pem" "$3" >/dev/null
}
for pair in issuer:server tls-edge:edge; do
  dir=${pair%%:*}; alias=${pair##*:}; pass="$ROOT/$dir/tls.pass"; store="$NEW/$dir/tls.p12"
  stage "$dir/tls.p12"
  cert_of "$dir" "$alias" > "$WORK/old.pem"
  subject=$(openssl x509 -noout -subject -nameopt multiline -in "$WORK/old.pem" | sed -n 's/^ *commonName *= *//p' | head -n 1)
  keytool -genkeypair -alias "$alias" -keyalg RSA -keysize 2048 -validity "$DAYS" -dname "CN=$subject" -keystore "$store" -storetype PKCS12 -storepass:file "$pass" >/dev/null 2>&1
  keytool -certreq -alias "$alias" -keystore "$store" -storepass:file "$pass" -file "$WORK/request.csr" >/dev/null 2>&1
  sign "$WORK/old.pem" "$WORK/request.csr" "$WORK/new.pem"
  keytool -importcert -noprompt -alias ca -file "$WORK/ca.pem" -keystore "$store" -storepass:file "$pass" >/dev/null 2>&1
  keytool -importcert -noprompt -alias "$alias" -file "$WORK/new.pem" -keystore "$store" -storepass:file "$pass" >/dev/null 2>&1
done
if [ -f "$ROOT/db/server.crt" ]; then
  stage db/server.crt; stage db/server.key
  openssl req -new -newkey rsa:2048 -nodes -subj "${MEDICURIA_TLS_SLASH:-/}CN=postgres" -keyout "$NEW/db/server.key" -out "$WORK/request.csr" 2>/dev/null
  sign "$ROOT/db/server.crt" "$WORK/request.csr" "$NEW/db/server.crt"
fi
# Every copy of the authority's certificate, wherever an init script put one.
old=$(sha256sum < "$ROOT/web/ca.pem")
(cd "$ROOT" && find . -name 'ca.pem' -type f ! -path './.tls-*') | sed 's#^\./##' > "$WORK/cas"
while IFS= read -r f; do
  if [ "$(sha256sum < "$ROOT/$f")" = "$old" ]; then stage "$f"; cp "$WORK/ca.pem" "$NEW/$f"; else echo "left alone (another authority): $f"; fi
done < "$WORK/cas"
# Every Java trust store; its password is in the settings beside it.
(cd "$ROOT" && find . -name 'truststore.p12' -type f ! -path './.tls-*') | sed 's#^\./##' > "$WORK/stores"
while IFS= read -r f; do
  sed -n 's/.*-Djavax\.net\.ssl\.trustStorePassword=\([A-Za-z0-9]*\).*/\1/p' "$ROOT/$(dirname "$f")/service.env" 2>/dev/null | tail -n 1 | tr -d '\n' > "$WORK/trust.pass"
  [ -s "$WORK/trust.pass" ] || { echo "no password found for $f; nothing was changed" >&2; exit 1; }
  stage "$f"; cp "$ROOT/$f" "$NEW/$f"
  keytool -delete -alias ca -keystore "$NEW/$f" -storepass:file "$WORK/trust.pass" >/dev/null 2>&1
  keytool -importcert -noprompt -alias ca -file "$WORK/ca.pem" -keystore "$NEW/$f" -storepass:file "$WORK/trust.pass" >/dev/null 2>&1
done < "$WORK/stores"

KEEP="$ROOT/.tls-before-$STAMP"; mkdir -m 700 "$KEEP"
while IFS= read -r f; do mkdir -p "$KEEP/$(dirname "$f")"; cp -p "$ROOT/$f" "$KEEP/$f"; done < "$WORK/list"
put_back() {
  code=$?
  if [ "$code" -ne 0 ]; then
    while IFS= read -r f; do cat "$KEEP/$f" > "$ROOT/$f"; done < "$WORK/list"
    echo 'FAILED: the old certificates were put back' >&2
  fi
  rm -rf -- "$WORK"
  exit "$code"
}
trap put_back EXIT
while IFS= read -r f; do cat "$NEW/$f" > "$ROOT/$f"; done < "$WORK/list"
report
echo "renewed: $(wc -l < "$WORK/list" | tr -d ' ') files; the old ones are in $KEEP"
