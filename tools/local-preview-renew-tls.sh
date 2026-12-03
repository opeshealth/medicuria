#!/usr/bin/env bash
# Local synthetic preview only: replace expired TLS, preserve all application credentials/data.
set -Eeuo pipefail
umask 077
ROOT=/secrets
WORK="$ROOT/.tls-renewal-$(date -u +%Y%m%dT%H%M%S)-$(cat /proc/sys/kernel/random/uuid)"
TMP=$(mktemp -d)
cleanup(){ case "$TMP" in /tmp/tmp.*) rm -rf -- "$TMP";; *) return 1;; esac; }
trap cleanup EXIT
mkdir -m 700 "$WORK" "$WORK/backup" "$WORK/staged"
non_tls_digest(){ find "$ROOT" -type f ! -path "$ROOT/.tls-renewal-*/*" ! -name tls.p12 ! -name truststore.p12 ! -name ca.pem -exec sha256sum {} \; | sort | sha256sum | cut -d' ' -f1; }
BEFORE=$(non_tls_digest)
: > "$WORK/manifest"
for relative in issuer/tls.p12 tls-edge/tls.p12 web/ca.pem; do printf '%s\n' "$relative" >> "$WORK/manifest"; done
find "$ROOT" -mindepth 2 -maxdepth 2 -name truststore.p12 -type f -printf '%P\n' | sort >> "$WORK/manifest"
[ "$(wc -l < "$WORK/manifest")" -eq 21 ]
[ "$(grep -c "/truststore.p12$" "$WORK/manifest")" -eq 18 ]
while IFS= read -r relative; do
 case "$relative" in issuer/tls.p12|tls-edge/tls.p12|web/ca.pem|*-core/truststore.p12) ;; *) echo 'Unexpected TLS consumer'; exit 1;; esac
 test -f "$ROOT/$relative" && test ! -L "$ROOT/$relative"
 mkdir -p "$WORK/backup/$(dirname "$relative")" "$WORK/staged/$(dirname "$relative")"
 cp -p "$ROOT/$relative" "$WORK/backup/$relative"
done < "$WORK/manifest"
od -An -N32 -tx1 /dev/urandom | tr -d ' \n' > "$TMP/ca.pass"
keytool -genkeypair -alias ca -keyalg RSA -keysize 3072 -validity 365 -dname 'CN=MEDICURIA LOCAL TEST CA 2026-11-28' -ext bc:c -ext ku=keyCertSign,cRLSign -keystore "$TMP/ca.p12" -storetype PKCS12 -storepass:file "$TMP/ca.pass" >/dev/null 2>&1
keytool -exportcert -alias ca -keystore "$TMP/ca.p12" -storepass:file "$TMP/ca.pass" -rfc -file "$TMP/ca.pem" >/dev/null 2>&1
WEB_HOST=${MEDICURIA_SYNTHETIC_WEB_HOST:-web-synthetic.test}
EDGE_NAMES="dns:clinical-cell.synthetic.internal,dns:privacy-api-synthetic.test,dns:$WEB_HOST,dns:clinical-api-synthetic.test,dns:scheduling-api-synthetic.test,dns:ops-api-synthetic.test,dns:hr-api-synthetic.test,dns:nutrition-api-synthetic.test,dns:analytics-api-synthetic.test,dns:audit-api-synthetic.test,dns:content-api-synthetic.test,dns:fleet-api-synthetic.test,dns:integrations-api-synthetic.test,dns:offline-api-synthetic.test,dns:reliability-api-synthetic.test,dns:pharmacy-api-synthetic.test,dns:insurance-api-synthetic.test,dns:specialty-api-synthetic.test,dns:referrals-api-synthetic.test,dns:portal-api-synthetic.test"
for consumer in issuer tls-edge; do
 if [ "$consumer" = issuer ]; then alias=server; name=oidc-synthetic.test; sans=dns:oidc-synthetic.test; else alias=edge; name=$WEB_HOST; sans="$EDGE_NAMES"; fi
 target="$WORK/staged/$consumer/tls.p12"
 keytool -genkeypair -alias "$alias" -keyalg RSA -keysize 3072 -validity 90 -dname "CN=$name" -keystore "$target" -storetype PKCS12 -storepass:file "$ROOT/$consumer/tls.pass" >/dev/null 2>&1
 keytool -certreq -alias "$alias" -keystore "$target" -storepass:file "$ROOT/$consumer/tls.pass" -file "$TMP/request.csr" >/dev/null 2>&1
 keytool -gencert -alias ca -keystore "$TMP/ca.p12" -storepass:file "$TMP/ca.pass" -infile "$TMP/request.csr" -validity 90 -rfc -ext "san=$sans" -ext eku=serverAuth -ext ku=digitalSignature,keyEncipherment -outfile "$TMP/server.pem" >/dev/null 2>&1
 keytool -importcert -noprompt -alias ca -file "$TMP/ca.pem" -keystore "$target" -storepass:file "$ROOT/$consumer/tls.pass" >/dev/null 2>&1
 keytool -importcert -noprompt -alias "$alias" -file "$TMP/server.pem" -keystore "$target" -storepass:file "$ROOT/$consumer/tls.pass" >/dev/null 2>&1
 keytool -list -alias "$alias" -keystore "$target" -storepass:file "$ROOT/$consumer/tls.pass" >/dev/null 2>&1
done
cp "$TMP/ca.pem" "$WORK/staged/web/ca.pem"
while IFS= read -r relative; do
 case "$relative" in */truststore.p12)
  service=$(dirname "$relative")
  sed -n 's/.*-Djavax.net.ssl.trustStorePassword=\([a-fA-F0-9]*\).*/\1/p' "$ROOT/$service/service.env" > "$TMP/trust.pass"
  grep -Eq '^[a-fA-F0-9]{48}$' "$TMP/trust.pass"
  cp -p "$ROOT/$relative" "$WORK/staged/$relative"
  keytool -delete -alias ca -keystore "$WORK/staged/$relative" -storepass:file "$TMP/trust.pass" >/dev/null 2>&1
  keytool -importcert -noprompt -alias ca -file "$TMP/ca.pem" -keystore "$WORK/staged/$relative" -storepass:file "$TMP/trust.pass" >/dev/null 2>&1
 ;; esac
done < "$WORK/manifest"
[ "$BEFORE" = "$(non_tls_digest)" ]
APPLY=1
rollback(){ code=$?; if [ "${APPLY:-0}" = 1 ]; then while IFS= read -r relative; do cp -p "$WORK/backup/$relative" "$ROOT/$relative"; done < "$WORK/manifest"; echo 'TLS update rolled back'; fi; exit "$code"; }
trap rollback ERR
while IFS= read -r relative; do
 chown --reference="$ROOT/$relative" "$WORK/staged/$relative"
 chmod --reference="$ROOT/$relative" "$WORK/staged/$relative"
 mv -f "$WORK/staged/$relative" "$ROOT/$relative"
done < "$WORK/manifest"
[ "$BEFORE" = "$(non_tls_digest)" ]
APPLY=0
printf 'TLS_RENEWED files=%s credentials_unchanged=true backup=%s\n' "$(wc -l < "$WORK/manifest")" "$WORK"
