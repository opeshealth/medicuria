#!/bin/sh
# Generates throwaway secrets into the stack's named volume, once per volume. Nothing here is committed or reused between stacks.
# One subdirectory per consumer, mounted with volume subpath, so a service sees only its own credentials.
set -eu
umask 077
OUT=/secrets
[ -f "$OUT/.done" ] && { echo "secrets already generated for this volume"; exit 0; }

hex() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
uuid() { cat /proc/sys/kernel/random/uuid; }

ISSUER=https://oidc-synthetic.test
KID=synthetic-test-issuer-1
JAVA_OPTS_COMMON="-XX:+UseSerialGC -Xss256k -Xmx128m -XX:MaxMetaspaceSize=110m -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError"

mkdir -p "$OUT/issuer" "$OUT/db" "$OUT/seed" "$OUT/probe"
TMP=$(mktemp -d)

# TLS for the issuer: a CA that lives only in this volume, trusted only by this stack's JVMs.
CA_PASS=$(hex); TLS_PASS=$(hex); TRUST_PASS=$(hex)
keytool -genkeypair -alias ca -keyalg RSA -keysize 2048 -validity 7 -dname "CN=SYNTHETIC ONLY CA" -ext bc:c \
  -keystore "$TMP/ca.p12" -storetype PKCS12 -storepass "$CA_PASS" 2>/dev/null
keytool -genkeypair -alias server -keyalg RSA -keysize 2048 -validity 7 -dname "CN=oidc-synthetic.test" \
  -keystore "$OUT/issuer/tls.p12" -storetype PKCS12 -storepass "$TLS_PASS" 2>/dev/null
keytool -certreq -alias server -keystore "$OUT/issuer/tls.p12" -storepass "$TLS_PASS" 2>/dev/null | \
  keytool -gencert -alias ca -keystore "$TMP/ca.p12" -storepass "$CA_PASS" -validity 7 -rfc \
    -ext san=dns:oidc-synthetic.test -ext eku=serverAuth -outfile "$TMP/server.pem" 2>/dev/null
keytool -exportcert -alias ca -keystore "$TMP/ca.p12" -storepass "$CA_PASS" -rfc -file "$TMP/ca.pem" 2>/dev/null
keytool -importcert -noprompt -alias ca -file "$TMP/ca.pem" -keystore "$OUT/issuer/tls.p12" -storepass "$TLS_PASS" 2>/dev/null
keytool -importcert -noprompt -alias server -file "$TMP/server.pem" -keystore "$OUT/issuer/tls.p12" -storepass "$TLS_PASS" 2>/dev/null
keytool -importcert -noprompt -alias ca -file "$TMP/ca.pem" -keystore "$TMP/truststore.p12" -storetype PKCS12 -storepass "$TRUST_PASS" 2>/dev/null
printf '%s' "$TLS_PASS" > "$OUT/issuer/tls.pass"
printf '%s' "$ISSUER" > "$OUT/issuer/issuer_url"

# Token-signing key, created by the repository's own test kit. The issuer and clinical-core only ever receive the public half.
export SYNQORIA_TEST_DEPLOYMENT=true SYNQORIA_PROFILE=test-deployment
export SYNQORIA_SYNTHETIC_DATA_ACK=I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS
KIT=$(java -cp /app/app.jar org.synqoria.testdeployment.SyntheticTestKit generate-key "$OUT/probe/signing.pk8" "$KID")
N=$(printf '%s\n' "$KIT" | sed -n 's/^SYNQORIA_TEST_ISSUER_JWK_N=//p')
THUMB=$(printf '%s\n' "$KIT" | sed -n 's/^SYNQORIA_TEST_ISSUER_JWK_THUMBPRINT=//p')
printf '%s' "$N" > "$OUT/issuer/jwk_n"
printf '%s' "$KID" > "$OUT/issuer/jwk_kid"

ADMIN=$(hex)
printf '%s' "$ADMIN" > "$OUT/db/postgres_password"
: > "$OUT/db/role_passwords"

# dir|env-prefix|database|runtime role
while IFS='|' read -r svc prefix db role; do
  [ -n "$svc" ] || continue
  PW=$(hex)
  printf '%s %s %s\n' "$db" "$role" "$PW" >> "$OUT/db/role_passwords"
  mkdir -p "$OUT/$svc"
  cp "$TMP/truststore.p12" "$OUT/$svc/truststore.p12"
  {
    printf "export SYNQORIA_%s_DB_PASSWORD='%s'\n" "$prefix" "$PW"
    printf "export JAVA_OPTS='%s -Djavax.net.ssl.trustStore=/run/synqoria/truststore.p12 -Djavax.net.ssl.trustStoreType=PKCS12 -Djavax.net.ssl.trustStorePassword=%s'\n" "$JAVA_OPTS_COMMON" "$TRUST_PASS"
    [ "$svc" = cell-lifecycle-core ] && printf "export SYNQORIA_FLEET_ROUTING_KEY='%s'\n" "$(hex)"
    :
  } > "$OUT/$svc/service.env"
done <<'EOF'
analytics-core|ANALYTICS|analytics_synthetic_test|synqoria_analytics_runtime
audit-core|AUDIT|audit_synthetic_test|synqoria_audit_runtime
cell-lifecycle-core|FLEET|fleet_synthetic_test|synqoria_fleet_runtime
clinical-content-core|CONTENT|content_synthetic_test|synqoria_content_runtime
hr-payroll-core|HR|hr_synthetic_test|synqoria_hr_runtime
integration-management-core|INTEGRATION_MANAGEMENT|integration_synthetic_test|synqoria_integration_runtime
nutrition-core|NUTRITION|nutrition_synthetic_test|synqoria_nutrition_runtime
offline-sync-core|OFFLINE|offline_synthetic_test|synqoria_offline_runtime
operations-core|OPS|operations_synthetic_test|synqoria_operations_runtime
portal-core|PORTAL|portal_synthetic_test|synqoria_portal_runtime
privacy-core|PRIVACY|privacy_synthetic_test|synqoria_privacy_runtime
referrals-core|REFERRAL|referrals_synthetic_test|synqoria_referral_runtime
reliability-core|RELIABILITY|reliability_synthetic_test|synqoria_reliability_runtime
scheduling-core|SCHEDULING|scheduling_synthetic_test|synqoria_schedule_runtime
EOF

# clinical-core: the PR #346 synthetic composition root. Synthetic roster, identifiers random per stack.
TENANT=$(uuid); FACILITY=$(uuid); ACTOR=$(uuid); PATIENT=$(uuid); CELL=$(uuid); APPROVER=$(uuid); DECEDENT=$(uuid); ISSUER_ACTOR=$(uuid)
CC_PW=$(hex)
printf 'clinical_synthetic_test synqoria_clinical_runtime %s\n' "$CC_PW" >> "$OUT/db/role_passwords"
mkdir -p "$OUT/clinical-core"
cat > "$OUT/clinical-core/roster.txt" <<EOF
schema=synqoria.synthetic-roster.v1
synthetic=true
grant.1.actor=$ACTOR
grant.1.tenant=$TENANT
grant.1.facility=$FACILITY
grant.1.capabilities=encounter.provision
grant.1.patients=$PATIENT
grant.1.facilityActive=true
grant.1.shiftActive=true
grant.1.revoked=false
EOF
cat > "$OUT/clinical-core/service.env" <<EOF
export SYNQORIA_TEST_DB_PASSWORD='$CC_PW'
export SYNQORIA_TEST_ISSUER_JWK_N='$N'
export SYNQORIA_TEST_ISSUER_JWK_THUMBPRINT='$THUMB'
export SYNQORIA_TEST_DATA_KEY_B64='$(head -c32 /dev/urandom | base64 -w0)'
export JAVA_OPTS='-XX:+UseSerialGC -Xmx96m -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError'
EOF

# Non-privileged helper roles the migrations grant to. They get a random password nobody receives.
for role in synqoria_lookup_indexer synqoria_outbox_dispatcher synqoria_nutrition_dispatcher synqoria_schedule_dispatcher synqoria_operations_evidence_issuer; do
  printf '%s %s\n' "$role" "$(hex)"
done > "$OUT/db/helper_roles"

cat > "$OUT/seed/ids.env" <<EOF
CELL=$CELL
FACILITY=$FACILITY
ACTOR=$ACTOR
APPROVER=$APPROVER
DECEDENT=$DECEDENT
ISSUER_ACTOR=$ISSUER_ACTOR
EOF
printf '%s' "$ADMIN" > "$OUT/seed/postgres_password"

cat > "$OUT/probe/ids.env" <<EOF
ACTOR=$ACTOR
TENANT=$TENANT
FACILITY=$FACILITY
PATIENT=$PATIENT
KID=$KID
EOF

rm -rf "$TMP"
# Ownership per consumer: services run as uid 10001, the postgres image as uid 999.
chown -R 10001:10001 "$OUT"
chown -R 999:999 "$OUT/db" "$OUT/seed"
touch "$OUT/.done"
echo "throwaway secrets generated"
