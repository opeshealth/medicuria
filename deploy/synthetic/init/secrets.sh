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
cp "$OUT/probe/signing.pk8" "$OUT/issuer/signing.pk8"
N=$(printf '%s\n' "$KIT" | sed -n 's/^SYNQORIA_TEST_ISSUER_JWK_N=//p')
THUMB=$(printf '%s\n' "$KIT" | sed -n 's/^SYNQORIA_TEST_ISSUER_JWK_THUMBPRINT=//p')
printf '%s' "$N" > "$OUT/issuer/jwk_n"
printf '%s' "$KID" > "$OUT/issuer/jwk_kid"

# TLS edge for the browser and the web BFF (the BFFs require https upstreams): certificate from the same throw-away CA.
EDGE_PASS=$(hex)
mkdir -p "$OUT/tls-edge" "$OUT/web"
keytool -genkeypair -alias edge -keyalg RSA -keysize 2048 -validity 7 -dname "CN=web-synthetic.test" \
  -keystore "$OUT/tls-edge/tls.p12" -storetype PKCS12 -storepass "$EDGE_PASS" 2>/dev/null
keytool -certreq -alias edge -keystore "$OUT/tls-edge/tls.p12" -storepass "$EDGE_PASS" 2>/dev/null | \
  keytool -gencert -alias ca -keystore "$TMP/ca.p12" -storepass "$CA_PASS" -validity 7 -rfc \
    -ext san=dns:clinical-cell.synthetic.internal,dns:privacy-api-synthetic.test,dns:web-synthetic.test,dns:clinical-api-synthetic.test,dns:scheduling-api-synthetic.test,dns:ops-api-synthetic.test,dns:hr-api-synthetic.test,dns:nutrition-api-synthetic.test,dns:analytics-api-synthetic.test,dns:audit-api-synthetic.test,dns:content-api-synthetic.test,dns:fleet-api-synthetic.test,dns:integrations-api-synthetic.test,dns:offline-api-synthetic.test,dns:reliability-api-synthetic.test -ext eku=serverAuth -outfile "$TMP/edge.pem" 2>/dev/null
keytool -importcert -noprompt -alias ca -file "$TMP/ca.pem" -keystore "$OUT/tls-edge/tls.p12" -storepass "$EDGE_PASS" 2>/dev/null
keytool -importcert -noprompt -alias edge -file "$TMP/edge.pem" -keystore "$OUT/tls-edge/tls.p12" -storepass "$EDGE_PASS" 2>/dev/null
printf '%s' "$EDGE_PASS" > "$OUT/tls-edge/tls.pass"
cp "$TMP/ca.pem" "$OUT/web/ca.pem"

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
grant.1.capabilities=encounter.provision,patient:register,patient:read,patient:update,patient:identity-review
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
export JAVA_OPTS='-XX:+UseSerialGC -Xmx96m -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError -Djavax.net.ssl.trustStore=/run/synqoria/truststore.p12 -Djavax.net.ssl.trustStoreType=PKCS12 -Djavax.net.ssl.trustStorePassword=$TRUST_PASS'
EOF
cp "$TMP/truststore.p12" "$OUT/clinical-core/truststore.p12"
# SYNTHETIC policy lines for the M32 port (capability|purpose|recipient|operation). A real deployment supplies its own governed mapping.
for R in patient.demographics encounter.summary encounter.audit note.read observation.read; do
  printf '%s|SYNTHETIC_E2E_CARE|SYNTHETIC_CARE_TEAM|READ\n' "$R"
done > "$OUT/clinical-core/m32_policy.txt"

# Issuer client and synthetic staff personas: key|label|sub|tenant|facility|cell|aud|profile|perms. Per-persona tokens: services have different claim contracts.
WEB_PORT=${SYNQORIA_SYNTHETIC_WEB_PORT:-13443}
printf 'synqoria-synthetic-web' > "$OUT/issuer/client_id"
WEB_CLIENT_SECRET=$(hex)
printf '%s' "$WEB_CLIENT_SECRET" > "$OUT/issuer/client_secret"
printf "export SYNQORIA_OPS_OIDC_CLIENT_SECRET='%s'\n" "$WEB_CLIENT_SECRET" > "$OUT/web/service.env"
printf 'synqoria-synthetic-clinical' > "$OUT/issuer/clinical_audience"
M32_CLIENT_SECRET=$(hex)
printf 'synqoria-synthetic-clinical-m32|%s|synqoria-synthetic-privacy|%s|%s|m32:policy_evaluate' "$M32_CLIENT_SECRET" "$CELL" "$FACILITY" > "$OUT/issuer/service_client"
printf '%s' "$M32_CLIENT_SECRET" > "$OUT/clinical-core/m32_client_secret"
printf 'https://web-synthetic.test:%s/api/operations/auth/callback' "$WEB_PORT" > "$OUT/issuer/redirect_uri"
SCHEDULER=$(uuid); WARD=$(uuid); STORES=$(uuid); TRIAGE=$(uuid); CLINICIAN=$(uuid); WARDMGR=$(uuid); ADMITAPPROVER=$(uuid); DIRMAKER=$(uuid); DIRCHECKER=$(uuid); DIRACTIVATOR=$(uuid)
CLIN=synqoria-synthetic-clinical
PRIV=synqoria-synthetic-privacy
cat > "$OUT/issuer/personas.txt" <<PERS
registrar|SYNTHETIC registration clerk|$ACTOR|$TENANT|$FACILITY|$CELL|$CLIN=
wardclerk|SYNTHETIC ward clerk|$WARD|$TENANT|$FACILITY|$CELL|$CLIN=
triagenurse|SYNTHETIC triage nurse|$TRIAGE|$TENANT|$FACILITY|$CELL|$CLIN=
clinician|SYNTHETIC clinician|$CLINICIAN|$TENANT|$FACILITY|$CELL|$CLIN=
wardmanager|SYNTHETIC ward manager|$WARDMGR|$TENANT|$FACILITY|$CELL|$CLIN=
admissionapprover|SYNTHETIC admission approver|$ADMITAPPROVER|$TENANT|$FACILITY|$CELL|$CLIN=
directivemaker|SYNTHETIC M32 directive maker|$DIRMAKER|$TENANT|$FACILITY|$CELL|$PRIV=m32:directive_create
directivechecker|SYNTHETIC M32 directive checker|$DIRCHECKER|$TENANT|$FACILITY|$CELL|$PRIV=m32:directive_verify
directiveactivator|SYNTHETIC M32 directive activator|$DIRACTIVATOR|$TENANT|$FACILITY|$CELL|$PRIV=m32:directive_activate
scheduler|SYNTHETIC scheduler|$SCHEDULER|$TENANT|$FACILITY|$CELL|synqoria-synthetic-scheduling=m02:read,m02:resource_write,m02:slot_publish,m02:book,m02:confirm,m02:arrive,m02:read_patient,m02:facility_settings
procurement|SYNTHETIC procurement officer|$STORES|$TENANT|$FACILITY|$CELL|synqoria-synthetic-operations=m21:read,m21:create,m21:submit
PERS
cat >> "$OUT/clinical-core/roster.txt" <<EOF2
grant.3.actor=$TRIAGE
grant.3.tenant=$TENANT
grant.3.facility=$FACILITY
grant.3.capabilities=triage:emergency-intake,triage:intake,patient:register,patient:identity-review,patient:read,patient:view,facility:view
grant.3.patients=
grant.3.facilityActive=true
grant.3.shiftActive=true
grant.3.revoked=false
grant.4.actor=$CLINICIAN
grant.4.tenant=$TENANT
grant.4.facility=$FACILITY
grant.4.capabilities=patient:read,patient:view,facility:view,encounter.read,encounter.write,note.read,note.write,observation.read,observation.write
grant.4.patients=$PATIENT
grant.4.facilityActive=true
grant.4.shiftActive=true
grant.4.revoked=false
grant.2.actor=$WARD
grant.2.tenant=$TENANT
grant.2.facility=$FACILITY
grant.2.capabilities=bed:read,bed:manage,bed:assign,adt:consent:record,encounter.read,encounter.provision,encounter.worklist,patient:read,patient:view,facility:view
grant.2.patients=$PATIENT
grant.2.facilityActive=true
grant.2.shiftActive=true
grant.2.revoked=false
grant.5.actor=$WARDMGR
grant.5.tenant=$TENANT
grant.5.facility=$FACILITY
grant.5.capabilities=bed:read,bed:manage,facility:view
grant.5.patients=
grant.5.facilityActive=true
grant.5.shiftActive=true
grant.5.revoked=false
grant.6.actor=$ADMITAPPROVER
grant.6.tenant=$TENANT
grant.6.facility=$FACILITY
grant.6.capabilities=encounter.write,encounter.read,encounter.admission.approve,patient:read,patient:view,facility:view
grant.6.patients=$PATIENT
grant.6.facilityActive=true
grant.6.shiftActive=true
grant.6.revoked=false
EOF2
# Non-secret actor ids the browser journey needs to name the ward clerk in a ward grant.
printf 'WARD=%s\n' "$WARD" > "$OUT/db/e2e_ids.env"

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
printf 'TENANT=%s
' "$TENANT" >> "$OUT/seed/ids.env"
printf 'SCHEDULER=%s\nSTORES=%s\nWARD=%s\nPATIENT=%s\n' "$SCHEDULER" "$STORES" "$WARD" "$PATIENT" >> "$OUT/seed/ids.env"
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
chown -R 1000:1000 "$OUT/web" "$OUT/tls-edge"
touch "$OUT/.done"
echo "throwaway secrets generated"
