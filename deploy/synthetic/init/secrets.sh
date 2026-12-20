#!/bin/sh
# Generates throwaway secrets into the stack's named volume, once per volume. Nothing here is committed or reused between stacks.
# One subdirectory per consumer, mounted with volume subpath, so a service sees only its own credentials.
set -eu
umask 077
OUT=/secrets
# The M40 backup archive volume belongs to reliability-core (uid 10001) alone, also on a stack whose secrets already exist.
if [ -d /backup-archive ]; then chown 10001:10001 /backup-archive; chmod 700 /backup-archive; fi
# JVM sizing is an install setting (docs/operations/PERFORMANCE-TUNING.md), applied on every start, also to a volume whose secrets exist:
# a managed line appended to each service.env that sets JAVA_OPTS. HotSpot keeps the last -Xmx/-XX value it reads, so it overrides the
# generated defaults. Patient-facing services (MEDICURIA_JVM_PRIORITY_SERVICES) get a larger heap and the full JIT (C2), so their steady
# speed is not capped by the quick C1-only compiler that suits small background workers.
tune_jvm() {
  # Hot tier: the services staff use all day (clinical-core: consultation, triage, vital signs, wards, laboratory, imaging;
  # pharmacy-core; operations-core: billing, cashier, gates). Bigger heap and G1, which keeps pauses short at this size.
  hot=" ${MEDICURIA_JVM_HOT_SERVICES:-clinical-core operations-core pharmacy-core} "
  prio=" ${MEDICURIA_JVM_PRIORITY_SERVICES:-portal-core staff-signin scheduling-core} "
  for f in "$OUT"/*/service.env; do
    [ -f "$f" ] || continue
    grep -q 'JAVA_OPTS=' "$f" || continue
    svc=$(basename "$(dirname "$f")")
    case "$hot" in
      *" $svc "*) opts="-Xms${MEDICURIA_JVM_HEAP_HOT_MIN:-256m} -Xmx${MEDICURIA_JVM_HEAP_HOT:-768m} -XX:MaxMetaspaceSize=256m -XX:TieredStopAtLevel=4 -XX:ReservedCodeCacheSize=${MEDICURIA_JVM_CODE_CACHE_HOT:-96m} -XX:-UseSerialGC -XX:+UseG1GC -XX:MaxGCPauseMillis=${MEDICURIA_JVM_GC_PAUSE_HOT_MS:-100}" ;;
      *)
        case "$prio" in
          *" $svc "*) opts="-Xmx${MEDICURIA_JVM_HEAP_PRIORITY:-320m} -XX:TieredStopAtLevel=${MEDICURIA_JVM_JIT_LEVEL_PRIORITY:-4} -XX:ReservedCodeCacheSize=${MEDICURIA_JVM_CODE_CACHE_PRIORITY:-64m} -XX:+UseSerialGC" ;;
          *) opts="-Xmx${MEDICURIA_JVM_HEAP_WORKER:-128m} -XX:TieredStopAtLevel=${MEDICURIA_JVM_JIT_LEVEL_WORKER:-1} -XX:ReservedCodeCacheSize=${MEDICURIA_JVM_CODE_CACHE_WORKER:-24m} -XX:+UseSerialGC" ;;
        esac ;;
    esac
    opts="$opts -XX:+ExitOnOutOfMemoryError ${MEDICURIA_JVM_EXTRA_OPTS:-}"
    # Values are flags only: refuse anything that could break out of the single-quoted line.
    case "$opts" in *"'"*|*'$'*|*'`'*|*';'*) echo "MEDICURIA_JVM_* settings may hold JVM flags only" >&2; exit 1 ;; esac
    grep -v '# medicuria-jvm-tuning$' "$f" > "$f.tmp"
    printf "export JAVA_OPTS=\"\$JAVA_OPTS %s\" # medicuria-jvm-tuning\n" "$opts" >> "$f.tmp"
    cat "$f.tmp" > "$f"; rm -f "$f.tmp"
  done
}
[ -f "$OUT/.done" ] && { tune_jvm; echo "secrets already generated for this volume"; exit 0; }

hex() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
uuid() { cat /proc/sys/kernel/random/uuid; }

# The sign-in service's address. The default is its private name; a stack that phones must reach names it under the web host, such as
# https://app.medicuria.com/oidc, and the TLS edge serves it there. https, a host name, an optional port and path, no trailing slash.
ISSUER=${MEDICURIA_SYNTHETIC_ISSUER:-https://oidc-synthetic.test}
printf '%s' "$ISSUER" | grep -Eq '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{2,5})?(/[A-Za-z0-9._~-]+)*$' || { echo 'MEDICURIA_SYNTHETIC_ISSUER is not an https address without a trailing slash' >&2; exit 1; }
KID=synthetic-test-issuer-1
JAVA_OPTS_COMMON="-XX:+UseSerialGC -Xss256k -Xmx128m -XX:MaxMetaspaceSize=110m -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError"

mkdir -p "$OUT/issuer" "$OUT/db" "$OUT/seed" "$OUT/probe"
TMP=$(mktemp -d)

# TLS for the issuer: a CA that lives only in this volume, trusted only by this stack's JVMs.
# Certificates outlive a one-month pilot. MEDICURIA_SYNTHETIC_CERT_DAYS overrides the lifetime.
CERT_DAYS=${MEDICURIA_SYNTHETIC_CERT_DAYS:-90}
CA_PASS=$(hex); TLS_PASS=$(hex); TRUST_PASS=$(hex)
keytool -genkeypair -alias ca -keyalg RSA -keysize 2048 -validity "$CERT_DAYS" -dname "CN=SYNTHETIC ONLY CA" -ext bc:c \
  -keystore "$TMP/ca.p12" -storetype PKCS12 -storepass "$CA_PASS" 2>/dev/null
keytool -genkeypair -alias server -keyalg RSA -keysize 2048 -validity "$CERT_DAYS" -dname "CN=oidc-synthetic.test" \
  -keystore "$OUT/issuer/tls.p12" -storetype PKCS12 -storepass "$TLS_PASS" 2>/dev/null
keytool -certreq -alias server -keystore "$OUT/issuer/tls.p12" -storepass "$TLS_PASS" 2>/dev/null | \
  keytool -gencert -alias ca -keystore "$TMP/ca.p12" -storepass "$CA_PASS" -validity "$CERT_DAYS" -rfc \
    -ext san=dns:oidc-synthetic.test -ext eku=serverAuth -outfile "$TMP/server.pem" 2>/dev/null
keytool -exportcert -alias ca -keystore "$TMP/ca.p12" -storepass "$CA_PASS" -rfc -file "$TMP/ca.pem" 2>/dev/null
keytool -importcert -noprompt -alias ca -file "$TMP/ca.pem" -keystore "$OUT/issuer/tls.p12" -storepass "$TLS_PASS" 2>/dev/null
keytool -importcert -noprompt -alias server -file "$TMP/server.pem" -keystore "$OUT/issuer/tls.p12" -storepass "$TLS_PASS" 2>/dev/null
keytool -importcert -noprompt -alias ca -file "$TMP/ca.pem" -keystore "$TMP/truststore.p12" -storetype PKCS12 -storepass "$TRUST_PASS" 2>/dev/null
printf '%s' "$TLS_PASS" > "$OUT/issuer/tls.pass"
printf '%s' "$ISSUER" > "$OUT/issuer/issuer_url"

# Token-signing key, created by the repository's own test kit. The issuer and clinical-core only ever receive the public half.
export MEDICURIA_TEST_DEPLOYMENT=true MEDICURIA_PROFILE=test-deployment
export MEDICURIA_SYNTHETIC_DATA_ACK=I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS
KIT=$(java -cp /app/app.jar org.medicuria.testdeployment.SyntheticTestKit generate-key "$OUT/probe/signing.pk8" "$KID")
cp "$OUT/probe/signing.pk8" "$OUT/issuer/signing.pk8"
N=$(printf '%s\n' "$KIT" | sed -n 's/^MEDICURIA_TEST_ISSUER_JWK_N=//p')
THUMB=$(printf '%s\n' "$KIT" | sed -n 's/^MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT=//p')
printf '%s' "$N" > "$OUT/issuer/jwk_n"
printf '%s' "$KID" > "$OUT/issuer/jwk_kid"

# TLS edge for the browser and the web BFF (the BFFs require https upstreams): certificate from the same throw-away CA.
WEB_HOST=${MEDICURIA_SYNTHETIC_WEB_HOST:-web-synthetic.test}
printf '%s' "$WEB_HOST" | grep -Eq '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' || { echo 'MEDICURIA_SYNTHETIC_WEB_HOST is not a host name' >&2; exit 1; }
EDGE_PASS=$(hex)
mkdir -p "$OUT/tls-edge" "$OUT/web"
keytool -genkeypair -alias edge -keyalg RSA -keysize 2048 -validity "$CERT_DAYS" -dname "CN=$WEB_HOST" \
  -keystore "$OUT/tls-edge/tls.p12" -storetype PKCS12 -storepass "$EDGE_PASS" 2>/dev/null
keytool -certreq -alias edge -keystore "$OUT/tls-edge/tls.p12" -storepass "$EDGE_PASS" 2>/dev/null | \
  keytool -gencert -alias ca -keystore "$TMP/ca.p12" -storepass "$CA_PASS" -validity "$CERT_DAYS" -rfc \
    -ext san=dns:clinical-cell.synthetic.internal,dns:privacy-api-synthetic.test,dns:$WEB_HOST,dns:clinical-api-synthetic.test,dns:programmes-api-synthetic.test,dns:scheduling-api-synthetic.test,dns:ops-api-synthetic.test,dns:hr-api-synthetic.test,dns:nutrition-api-synthetic.test,dns:analytics-api-synthetic.test,dns:audit-api-synthetic.test,dns:content-api-synthetic.test,dns:fleet-api-synthetic.test,dns:integrations-api-synthetic.test,dns:offline-api-synthetic.test,dns:reliability-api-synthetic.test,dns:pharmacy-api-synthetic.test,dns:insurance-api-synthetic.test,dns:specialty-api-synthetic.test,dns:referrals-api-synthetic.test,dns:portal-api-synthetic.test -ext eku=serverAuth -outfile "$TMP/edge.pem" 2>/dev/null
keytool -importcert -noprompt -alias ca -file "$TMP/ca.pem" -keystore "$OUT/tls-edge/tls.p12" -storepass "$EDGE_PASS" 2>/dev/null
keytool -importcert -noprompt -alias edge -file "$TMP/edge.pem" -keystore "$OUT/tls-edge/tls.p12" -storepass "$EDGE_PASS" 2>/dev/null
printf '%s' "$EDGE_PASS" > "$OUT/tls-edge/tls.pass"
cp "$TMP/ca.pem" "$OUT/web/ca.pem"
# The edge checks the issuer's certificate against this CA when it serves the issuer under the web host.
cp "$TMP/ca.pem" "$OUT/tls-edge/ca.pem"

# The M07 to M26 delivery worker accepts its database only with a verified certificate.
openssl req -new -newkey rsa:2048 -nodes -subj /CN=postgres -keyout "$TMP/pg.key" -out "$TMP/pg.csr" 2>/dev/null
keytool -gencert -alias ca -keystore "$TMP/ca.p12" -storepass "$CA_PASS" -validity "$CERT_DAYS" -rfc -ext san=dns:postgres -ext eku=serverAuth -infile "$TMP/pg.csr" -outfile "$OUT/db/server.crt" 2>/dev/null
cp "$TMP/pg.key" "$OUT/db/server.key"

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
    printf "export MEDICURIA_%s_DB_PASSWORD='%s'\n" "$prefix" "$PW"
    printf "export JAVA_OPTS='%s -Djavax.net.ssl.trustStore=/run/medicuria/truststore.p12 -Djavax.net.ssl.trustStoreType=PKCS12 -Djavax.net.ssl.trustStorePassword=%s'\n" "$JAVA_OPTS_COMMON" "$TRUST_PASS"
    [ "$svc" = cell-lifecycle-core ] && printf "export MEDICURIA_FLEET_ROUTING_KEY='%s'\n" "$(hex)"
    :
  } > "$OUT/$svc/service.env"
done <<'EOF'
analytics-core|ANALYTICS|analytics_synthetic_test|medicuria_analytics_runtime
audit-core|AUDIT|audit_synthetic_test|medicuria_audit_runtime
cell-lifecycle-core|FLEET|fleet_synthetic_test|medicuria_fleet_runtime
clinical-content-core|CONTENT|content_synthetic_test|medicuria_content_runtime
hr-payroll-core|HR|hr_synthetic_test|medicuria_hr_runtime
insurance-core|INSURANCE|insurance_synthetic_test|medicuria_insurance_runtime
integration-management-core|INTEGRATION_MANAGEMENT|integration_synthetic_test|medicuria_integration_runtime
nutrition-core|NUTRITION|nutrition_synthetic_test|medicuria_nutrition_runtime
offline-sync-core|OFFLINE|offline_synthetic_test|medicuria_offline_runtime
programmes-core|PROGRAMMES|programmes_synthetic_test|medicuria_programmes_runtime
operations-core|OPS|operations_synthetic_test|medicuria_operations_runtime
pharmacy-core|PHARMACY|pharmacy_synthetic_test|medicuria_pharmacy_runtime
portal-core|PORTAL|portal_synthetic_test|medicuria_portal_runtime
privacy-core|PRIVACY|privacy_synthetic_test|medicuria_privacy_runtime
referrals-core|REFERRAL|referrals_synthetic_test|medicuria_referral_runtime
audit-relay|AUDIT_RELAY|audit_relay_synthetic_test|medicuria_audit_relay_runtime
analytics-feed|ANALYTICS_FEED|analytics_feed_synthetic_test|medicuria_analytics_feed_runtime
reliability-core|RELIABILITY|reliability_synthetic_test|medicuria_reliability_runtime
scheduling-core|SCHEDULING|scheduling_synthetic_test|medicuria_schedule_runtime
specialty-core|SPECIALTY|specialty_synthetic_test|medicuria_specialty_runtime
EOF

# clinical-core: the PR #346 synthetic composition root. Synthetic roster, identifiers random per stack.
TENANT=$(uuid); FACILITY=$(uuid); ACTOR=$(uuid); PATIENT=$(uuid); CELL=$(uuid); APPROVER=$(uuid); DECEDENT=$(uuid); ISSUER_ACTOR=$(uuid)
# SYNTHETIC-DEMO inpatients (init/demo_dataset.py MAX_ADMISSIONS): ids for the demo baseline's admitted patients. They join the one synthetic patient in the
# care scope of the staff personas, so the role homes and the ward board show admitted patients. Unused when the demo dataset is not mounted.
DEMO_PATIENTS="$(uuid),$(uuid),$(uuid),$(uuid),$(uuid),$(uuid)"
CARE_SCOPE="$PATIENT,$DEMO_PATIENTS"
CC_PW=$(hex)
printf 'clinical_synthetic_test medicuria_clinical_runtime %s\n' "$CC_PW" >> "$OUT/db/role_passwords"
mkdir -p "$OUT/clinical-core"
# MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered lets care staff open every patient registered at the facility (a pilot registers
# new patients every day). The default keeps the listed patients as the only clinical scope.
cat > "$OUT/clinical-core/roster.txt" <<EOF
schema=medicuria.synthetic-roster.v1
synthetic=true
patientScope=${MEDICURIA_SYNTHETIC_PATIENT_SCOPE:-listed}
grant.1.actor=$ACTOR
grant.1.tenant=$TENANT
grant.1.facility=$FACILITY
grant.1.capabilities=encounter.provision,patient:register,patient:read,patient:update,patient:identity-review,patient:identity-proof,patient:attribute-read,patient:attribute-write,patient:search
grant.1.patients=$CARE_SCOPE
grant.1.facilityActive=true
grant.1.shiftActive=true
grant.1.revoked=false
EOF
# M03 asks M19 for the routine payment state as its own service principal. Its only grant is m19:clearance_read (seed.sh writes the workforce_grants row).
CLEARANCESVC=$(uuid); CLEARANCE_CLIENT_SECRET=$(hex)
printf '%s' "$CLEARANCE_CLIENT_SECRET" > "$OUT/clinical-core/m03_clearance_client_secret"
cat > "$OUT/clinical-core/service.env" <<EOF
export MEDICURIA_M03_CLEARANCE_ORIGIN='https://ops-api-synthetic.test:8443'
export MEDICURIA_M03_CLEARANCE_ISSUER='$ISSUER'
export MEDICURIA_M03_CLEARANCE_AUDIENCE='medicuria-synthetic-operations'
export MEDICURIA_M03_CLEARANCE_SERVICE_ACTOR_ID='$CLEARANCESVC'
export MEDICURIA_M03_CLEARANCE_TOKEN_ENDPOINT='$ISSUER/token'
export MEDICURIA_M03_CLEARANCE_CLIENT_ID='medicuria-synthetic-m03-clearance'
export MEDICURIA_M03_CLEARANCE_CLIENT_SECRET_FILE='/run/medicuria/m03_clearance_client_secret'
export MEDICURIA_M03_CLEARANCE_CELL_ID='$CELL'
export MEDICURIA_M03_CLEARANCE_TENANT_ID='$TENANT'
export MEDICURIA_TEST_DB_PASSWORD='$CC_PW'
export MEDICURIA_TEST_ISSUER_JWK_N='$N'
export MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT='$THUMB'
export MEDICURIA_TEST_DATA_KEY_B64='$(head -c32 /dev/urandom | base64 -w0)'
export JAVA_OPTS='-XX:+UseSerialGC -Xmx96m -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError -Djavax.net.ssl.trustStore=/run/medicuria/truststore.p12 -Djavax.net.ssl.trustStoreType=PKCS12 -Djavax.net.ssl.trustStorePassword=$TRUST_PASS'
EOF
cp "$TMP/truststore.p12" "$OUT/clinical-core/truststore.p12"
# M01 signs local identity proofs; M02 holds only the public key. The settings live in service.env, so a stack with older secrets keeps running without proofs.
openssl genpkey -algorithm ed25519 -out "$OUT/clinical-core/identity-proof.pk8"
mkdir -p "$OUT/scheduling-core/identity-proof-keys"
openssl pkey -in "$OUT/clinical-core/identity-proof.pk8" -pubout -out "$OUT/scheduling-core/identity-proof-keys/synthetic-proof-1.pem"
printf "export MEDICURIA_IDENTITY_PROOF_KEY_FILE='/run/medicuria/identity-proof.pk8'\nexport MEDICURIA_IDENTITY_PROOF_KEY_ID='synthetic-proof-1'\n" >> "$OUT/clinical-core/service.env"
printf "export MEDICURIA_SCHEDULING_IDENTITY_PROOF_KEYS_DIR='/run/medicuria/identity-proof-keys'\n" >> "$OUT/scheduling-core/service.env"
# SYNTHETIC policy lines for the M32 port (capability|purpose|recipient|operation). A real deployment supplies its own governed mapping.
for R in patient.demographics encounter.summary encounter.audit note.read observation.read; do
  printf '%s|SYNTHETIC_E2E_CARE|SYNTHETIC_CARE_TEAM|READ\n' "$R"
done > "$OUT/clinical-core/m32_policy.txt"

# Issuer client and synthetic staff personas: key|label|sub|tenant|facility|cell|aud|profile|perms. Per-persona tokens: services have different claim contracts.
WEB_PORT=${MEDICURIA_SYNTHETIC_WEB_PORT:-13443}
printf 'medicuria-synthetic-web' > "$OUT/issuer/client_id"
WEB_CLIENT_SECRET=$(hex)
printf '%s' "$WEB_CLIENT_SECRET" > "$OUT/issuer/client_secret"
printf "export MEDICURIA_OPS_OIDC_CLIENT_SECRET='%s'\n" "$WEB_CLIENT_SECRET" > "$OUT/web/service.env"
printf 'medicuria-synthetic-clinical' > "$OUT/issuer/clinical_audience"
M32_CLIENT_SECRET=$(hex)
AUDIT_RELAY_SECRET=$(hex); ANALYTICS_FEED_SECRET=$(hex); M13_FEED_SECRET=$(hex)
# Service clients: id|secret|audience|cell|facility|permissions. Each worker gets only its own ingest permission.
{
  printf 'medicuria-synthetic-clinical-m32|%s|medicuria-synthetic-privacy|%s|%s|m32:policy_evaluate\n' "$M32_CLIENT_SECRET" "$CELL" "$FACILITY"
  printf 'medicuria-synthetic-audit-relay|%s|medicuria-synthetic-audit|%s|%s|m34:ingest\n' "$AUDIT_RELAY_SECRET" "$CELL" "$FACILITY"
  printf 'medicuria-synthetic-analytics-feed|%s|medicuria-synthetic-analytics|%s|%s|m28:ingest\n' "$ANALYTICS_FEED_SECRET" "$CELL" "$FACILITY"
  printf 'medicuria-synthetic-m13-feed|%s|medicuria-synthetic-pharmacy|%s|%s|pharmacy.feed\n' "$M13_FEED_SECRET" "$CELL" "$FACILITY"
} > "$OUT/issuer/service_clients"
# M13 asks M08 whether a dispense release is authorized as the pharmacist (RFC 8693), as in production: the pharmacy token of the signed-in person is
# exchanged for a clinical-core token of the SAME person, so M08 checks that person's own medication:release:* capabilities in its roster. This client may
# exchange only a pharmacy-audience token and only for the clinical audience. The release gate itself (MEDICURIA_M13_ENABLED and its written authorization) is unchanged.
M13_EXCHANGE_SECRET=$(hex)
printf 'medicuria-synthetic-m13-release|%s|medicuria-synthetic-pharmacy|medicuria-synthetic-clinical\n' "$M13_EXCHANGE_SECRET" > "$OUT/issuer/exchange_clients"
printf "export MEDICURIA_M13_M08_BASE_URL='https://clinical-api-synthetic.test:8443' MEDICURIA_M13_M08_AUDIENCE='medicuria-synthetic-clinical' MEDICURIA_M13_TOKEN_EXCHANGE_ENDPOINT='%s/token' MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_ID='medicuria-synthetic-m13-release' MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_SECRET='%s'\n" "$ISSUER" "$M13_EXCHANGE_SECRET" >> "$OUT/pharmacy-core/service.env"
# M20 reads and settles against the M19 ledger as a service principal; its m19 grants are the workforce_grants row seed.sh writes.
BILLINGSVC=$(uuid); BILLING_CLIENT_SECRET=$(hex)
printf 'medicuria-synthetic-m20-ledger|%s|medicuria-synthetic-operations|%s|%s|m19:read,m19:payer|%s\n' "$BILLING_CLIENT_SECRET" "$CELL" "$FACILITY" "$BILLINGSVC" >> "$OUT/issuer/service_clients"
# M11 alerts to M37, and M07 allergy feed to M26: one service principal each, with one permission, asked from the issuer and renewed by the worker.
LABALERT=$(uuid); LABALERT_SECRET=$(hex); NUTRIWRITER=$(uuid); NUTRIWRITER_SECRET=$(hex); NUTRI_M32_SECRET=$(hex)
printf 'medicuria-synthetic-m11-alerts|%s|medicuria-synthetic-operations|%s|%s|m37:create|%s\n' "$LABALERT_SECRET" "$CELL" "$FACILITY" "$LABALERT" >> "$OUT/issuer/service_clients"
printf 'medicuria-synthetic-m07-writer|%s|medicuria-synthetic-nutrition|%s|%s|m26:clinical_feed|%s\n' "$NUTRIWRITER_SECRET" "$CELL" "$FACILITY" "$NUTRIWRITER" >> "$OUT/issuer/service_clients"
printf 'medicuria-synthetic-m07-m32|%s|medicuria-synthetic-privacy|%s|%s|m32:policy_evaluate\n' "$NUTRI_M32_SECRET" "$CELL" "$FACILITY" >> "$OUT/issuer/service_clients"
printf '%s' "$LABALERT_SECRET" > "$OUT/clinical-core/m11_alerts_client_secret"
# OHN client certificate expiry notices to M37: one service principal with one permission.
OHNNOTICE=$(uuid); OHNNOTICE_SECRET=$(hex)
printf 'medicuria-synthetic-ohn-notices|%s|medicuria-synthetic-operations|%s|%s|m37:create|%s
' "$OHNNOTICE_SECRET" "$CELL" "$FACILITY" "$OHNNOTICE" >> "$OUT/issuer/service_clients"
printf '%s' "$OHNNOTICE_SECRET" > "$OUT/programmes-core/notify_client_secret"
# M40 backup failure notices: reliability-core creates the M37 message as its own service principal.
BACKUPNOTICE=$(uuid); BACKUPNOTICE_SECRET=$(hex)
printf 'medicuria-synthetic-backup-notices|%s|medicuria-synthetic-operations|%s|%s|m37:create|%s
' "$BACKUPNOTICE_SECRET" "$CELL" "$FACILITY" "$BACKUPNOTICE" >> "$OUT/issuer/service_clients"
mkdir -p "$OUT/reliability-core"; printf '%s' "$BACKUPNOTICE_SECRET" > "$OUT/reliability-core/notify_client_secret"
# M06: codes and units from M30, device proof from M36 and critical alerts to M37. One service principal each, with only its own permissions and its own
# actor id (the chart refuses a shared one). The issuer gives each its token and the reader renews it; operations-core admits M36 and M37 through seed.sh grants.
M06CONTENT=$(uuid); M06CONTENT_SECRET=$(hex); M06DEVICES=$(uuid); M06DEVICES_SECRET=$(hex); M06ALERTS=$(uuid); M06ALERTS_SECRET=$(hex)
printf 'medicuria-synthetic-m06-content|%s|medicuria-synthetic-content|%s|%s|m30:activation_read,m30:package_read|%s\n' "$M06CONTENT_SECRET" "$CELL" "$FACILITY" "$M06CONTENT" >> "$OUT/issuer/service_clients"
printf 'medicuria-synthetic-m06-devices|%s|medicuria-synthetic-operations|%s|%s|m36:read|%s\n' "$M06DEVICES_SECRET" "$CELL" "$FACILITY" "$M06DEVICES" >> "$OUT/issuer/service_clients"
printf 'medicuria-synthetic-m06-alerts|%s|medicuria-synthetic-operations|%s|%s|m37:create|%s\n' "$M06ALERTS_SECRET" "$CELL" "$FACILITY" "$M06ALERTS" >> "$OUT/issuer/service_clients"
printf '%s' "$M06CONTENT_SECRET" > "$OUT/clinical-core/m06_content_client_secret"
printf '%s' "$M06DEVICES_SECRET" > "$OUT/clinical-core/m06_devices_client_secret"
printf '%s' "$M06ALERTS_SECRET" > "$OUT/clinical-core/m06_alerts_client_secret"
printf "export MEDICURIA_M06_CONTENT_SERVICE_ACTOR_ID='%s' MEDICURIA_M06_DEVICES_SERVICE_ACTOR_ID='%s' MEDICURIA_M06_ALERTS_SERVICE_ACTOR_ID='%s'\n" "$M06CONTENT" "$M06DEVICES" "$M06ALERTS" >> "$OUT/clinical-core/service.env"
printf "export MEDICURIA_TEST_CELL_ID='%s' MEDICURIA_TEST_TENANT_ID='%s' MEDICURIA_M11_ALERTS_SERVICE_ACTOR_ID='%s'\n" "$CELL" "$TENANT" "$LABALERT" >> "$OUT/clinical-core/service.env"
printf 'medicuria-synthetic-m03-clearance|%s|medicuria-synthetic-operations|%s|%s|m19:clearance_read|%s\n' "$CLEARANCE_CLIENT_SECRET" "$CELL" "$FACILITY" "$CLEARANCESVC" >> "$OUT/issuer/service_clients"
printf '%s' "$BILLING_CLIENT_SECRET" > "$OUT/insurance-core/ledger_client_secret"
printf '%s' "$M32_CLIENT_SECRET" > "$OUT/clinical-core/m32_client_secret"
# Browsers and the web app drop the default port, so 443 is left out of the registered address or it would never match.
if [ "$WEB_PORT" = 443 ]; then WEB_ORIGIN="https://$WEB_HOST"; else WEB_ORIGIN="https://$WEB_HOST:$WEB_PORT"; fi
printf '%s/api/operations/auth/callback' "$WEB_ORIGIN" > "$OUT/issuer/redirect_uri"
IDENTITYADMIN=$(uuid); CREDREC=$(uuid); CREDVER=$(uuid); SCHEDULER=$(uuid); WARD=$(uuid); STORES=$(uuid); TRIAGE=$(uuid); CLINICIAN=$(uuid); WARDMGR=$(uuid); ADMITAPPROVER=$(uuid); DIRMAKER=$(uuid); DIRCHECKER=$(uuid); DIRACTIVATOR=$(uuid)
# M07-M13 personas: one role per persona, no all-capability persona, and every maker and checker is a separate user.
ALLERGYREC=$(uuid); ALLERGYCHK=$(uuid); PRESCRIBER=$(uuid); MEDAUTH=$(uuid); MEDCFGMAKER=$(uuid); MEDCFGCHECK=$(uuid); MARNURSE=$(uuid); MARWITNESS=$(uuid); WARDNURSE=$(uuid)
NURSEPLAN=$(uuid); NURSECHECK=$(uuid); LABORDER=$(uuid); LABTECH=$(uuid); LABVERIFIER=$(uuid); LABCFGMAKER=$(uuid); LABCFGCHECK=$(uuid)
# Login-page demo personas: one role each, least privilege, no approval or configuration authority. PORTALACCT is the portal account of the one synthetic patient.
BILLING=$(uuid); HRMANAGER=$(uuid); STOREKEEPER=$(uuid); FACILITIES=$(uuid); DRIVER=$(uuid); DIETITIAN=$(uuid); MORTUARY=$(uuid); ITADMIN=$(uuid); AUDITOR=$(uuid); PORTALACCT=$(uuid)
IMGORDER=$(uuid); IMGTECH=$(uuid); IMGREPORT=$(uuid); IMGVERIFY=$(uuid); IMGCFGMAKER=$(uuid); IMGCFGCHECK=$(uuid); PHARMTECH=$(uuid); PHARMACIST=$(uuid); PHARMCHECK=$(uuid)
# Restricted accounts: same duty, no facility-wide access and no patient. They prove the refusals.
LABTECHBENCH=$(uuid); PHARMDENIED=$(uuid)
# Operations personas: one role each, makers and checkers are different people. M20/M17 use their own service audiences.
EVREQ=$(uuid); EVISSUE=$(uuid); SURGEON=$(uuid); SURGCFG=$(uuid); BBTECH=$(uuid); BBREVIEW=$(uuid); CASHIER=$(uuid); BILLAPPROVER=$(uuid); DEVTECH=$(uuid); DEVAPPROVER=$(uuid); CLAIMS=$(uuid); CLAIMCHECK=$(uuid); SPECCLIN=$(uuid); SPECCFG=$(uuid)
OPS=medicuria-synthetic-operations
EVR="m21:read,m21:evidence_request,m22:read,m22:evidence_request,m23:read,m23:evidence_request,m25:read,m25:evidence_request,m29:read,m29:evidence_request,m31:read,m31:evidence_request"
EVI="m21:read,m21:evidence_issue,m22:read,m22:evidence_issue,m23:read,m23:evidence_issue,m25:read,m25:evidence_issue,m29:read,m29:evidence_issue,m31:read,m31:evidence_issue"
# The surgeon books, checks readiness, operates, signs and hands over. Anaesthesia, the intraoperative record and recovery belong to the anaesthetist persona (personas.catalog).
SURGP="m14:read,m14:book,m14:schedule,m14:checklist,m14:readiness,m14:perform,m14:handover,m14:cancel,m14:sign"
SURGCP="m14:read,m14:configure,m14:configure_approve,m14:emergency_approve,m14:emergency_record"
BBP="m15:read,m15:intake,m15:reserve,m15:issue,m15:return,m15:discard,m15:bedside_verify,m15:administer,m15:monitor,m15:custody_receive"
BBR="m15:read,m15:screen_review,m15:return_review,m15:reaction_review,m15:audit"
BILLP="m19:read,m19:capture,m19:invoice,m19:issue,m19:post,m19:cashier,m19:print,m19:dispute,m19:refund_request,m19:reverse_charge,m19:config,m19:coverage_request"
BILLA="m19:read,m19:config_approve,m19:discount_approve,m19:refund_approve,m19:dispute_resolve,m19:shift_approve,m19:cancel_invoice,m19:relay_admin,m19:coverage_approve,m19:payment_verify"
DEVP="m36:read,m36:enrol,m36:associate,m36:ingest,m36:review,m36:gateway,m36:lifecycle,m36:map_propose,m36:model_propose,m36:policy_propose"
DEVA="m36:read,m36:activate,m36:verify,m36:map_decide,m36:model_decide,m36:policy_decide,m36:audit"
CLAIMP="m20:read,m20:coverage,m20:eligibility,m20:auth_request,m20:claim_prepare,m20:claim_validate,m20:claim_submit,m20:appeal,m20:cancel,m20:configure"
CLAIMR="m20:read,m20:payer_activate,m20:auth_record,m20:adjudicate,m20:adjudicate_confirm,m20:appeal_record,m20:settle"
SPECP="m17:read,m17:enrol,m17:assess,m17:advance,m17:followup,m17:link,m17:cancel,m17:close"
SPECC="m17:read,m17:configure,m17:approve_config"
OFFLINEOP=$(uuid); DEVICEVERIFIER=$(uuid); PORTALPATIENT=$(uuid)
# Navigation-lane personas (PRs #433-#453): one role each, every maker separate from its checker, no persona holds a whole module.
# The login-page demo personas (storekeeper, facilities, mortuary, hrmanager, dietitian) are unchanged; the workflow makers and checkers below are separate people.
STORESCLERK=$(uuid); ASSETOFFICER=$(uuid); MORTINTAKE=$(uuid); HROFFICER=$(uuid); DIETPLANNER=$(uuid)
PROCAPPROVER=$(uuid); PROCBUYER=$(uuid); STORESAPPROVER=$(uuid); ASSETAPPROVER=$(uuid); DISPATCHER=$(uuid)
MORTREVIEW=$(uuid); MORTAUTH=$(uuid); MORTHANDOVER=$(uuid); MORTCUSTODY=$(uuid)
HRAPPROVER=$(uuid); DIETCHECKER=$(uuid); KITCHEN=$(uuid)
PROCAP="m21:read,m21:approve,m21:match"
PROCBUY="m21:read,m21:order,m21:receive"
STOREP="m22:read,m22:create,m22:receive,m22:issue,m22:transfer,m22:count,m22:reserve,m22:return"
STOREA="m22:read,m22:approve,m22:release,m22:adjust"
ASSETP="m23:read,m23:create,m23:maintenance,m23:return"
ASSETA="m23:read,m23:commission,m23:activate,m23:retire"
DISPP="m25:read,m25:create,m25:assign"
MORTI="m27:read,m27:intake,m27:identify,m27:store,m27:transfer"
MORTR="m27:read,m27:review"
MORTA="m27:read,m27:authorize"
MORTH="m27:read,m27:handover"
MORTC="m27:read,m27:custody_receive"
HRM="m24:staff_read,m24:staff_manage,m24:contract_manage,m24:roster_read,m24:roster_manage,m24:leave_read,m24:leave_request"
HRA="m24:staff_read,m24:staff_approve,m24:contract_approve,m24:roster_read,m24:roster_review,m24:leave_read,m24:leave_decide"
DIETP="m26:worklist_read,m26:order_read,m26:order_prescribe,m26:order_amend,m26:order_cancel,m26:plan_manage,m26:subst_propose"
DIETC="m26:worklist_read,m26:order_read,m26:order_approve,m26:plan_release,m26:subst_decide,m26:dispatch_approve"
KITCH="m26:worklist_read,m26:order_read,m26:prep_record,m26:delivery_read,m26:delivery_record,m26:ack_record"
PHARM=medicuria-synthetic-pharmacy
CLIN=medicuria-synthetic-clinical
PRIV=medicuria-synthetic-privacy
# Single source of personas: every persona of the stack is listed in init/personas.catalog. The rows below are the personas whose grants
# live here (catalog audience "existing"); a catalog row for a key defined here is never minted again, so this heredoc always wins.
# tests/synthetic_personas_single_source.test.mjs fails if the two files disagree.
cat > "$OUT/issuer/personas.txt" <<PERS
registrar|SYNTHETIC registration clerk|$ACTOR|$TENANT|$FACILITY|$CELL|$CLIN=
wardclerk|SYNTHETIC ward clerk|$WARD|$TENANT|$FACILITY|$CELL|$CLIN=
triagenurse|SYNTHETIC triage nurse|$TRIAGE|$TENANT|$FACILITY|$CELL|$CLIN=
clinician|SYNTHETIC clinician|$CLINICIAN|$TENANT|$FACILITY|$CELL|$CLIN=;$OPS=m37:inbox
wardmanager|SYNTHETIC ward manager|$WARDMGR|$TENANT|$FACILITY|$CELL|$CLIN=
admissionapprover|SYNTHETIC admission approver|$ADMITAPPROVER|$TENANT|$FACILITY|$CELL|$CLIN=
directivemaker|SYNTHETIC M32 directive maker|$DIRMAKER|$TENANT|$FACILITY|$CELL|$PRIV=m32:directive_create
directivechecker|SYNTHETIC M32 directive checker|$DIRCHECKER|$TENANT|$FACILITY|$CELL|$PRIV=m32:directive_verify
directiveactivator|SYNTHETIC M32 directive activator|$DIRACTIVATOR|$TENANT|$FACILITY|$CELL|$PRIV=m32:directive_activate
privacyclerk|SYNTHETIC M32 consent clerk|$(cat /proc/sys/kernel/random/uuid)|$TENANT|$FACILITY|$CELL|$PRIV=m32:directive_create,m32:read
reportdesigner|SYNTHETIC M28 report designer|$(cat /proc/sys/kernel/random/uuid)|$TENANT|$FACILITY|$CELL|medicuria-synthetic-analytics=m28:report_manage,m28:report_read
contractauthor|SYNTHETIC M38 contract author|$(cat /proc/sys/kernel/random/uuid)|$TENANT|$FACILITY|$CELL|medicuria-synthetic-offline=m38:contract_manage,m38:sync_read
identityadmin|SYNTHETIC M01 identity administrator|$IDENTITYADMIN|$TENANT|$FACILITY|$CELL|$CLIN=
credentialrecorder|SYNTHETIC M05 credentialing clerk|$CREDREC|$TENANT|$FACILITY|$CELL|$CLIN=
credentialverifier|SYNTHETIC M05 credentialing officer|$CREDVER|$TENANT|$FACILITY|$CELL|$CLIN=
scheduler|SYNTHETIC scheduler|$SCHEDULER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-scheduling=m02:read,m02:resource_write,m02:slot_publish,m02:book,m02:confirm,m02:arrive,m02:read_patient,m02:facility_settings,m02:cancel,m02:waitlist,m02:waitlist_accept,m02:offer;$CLIN=
procurement|SYNTHETIC procurement officer|$STORES|$TENANT|$FACILITY|$CELL|medicuria-synthetic-operations=m21:read,m21:create,m21:submit
allergyrecorder|SYNTHETIC M07 allergy recorder|$ALLERGYREC|$TENANT|$FACILITY|$CELL|$CLIN=
allergychecker|SYNTHETIC M07 reconciliation checker|$ALLERGYCHK|$TENANT|$FACILITY|$CELL|$CLIN=
prescriber|SYNTHETIC M08 prescriber|$PRESCRIBER|$TENANT|$FACILITY|$CELL|$CLIN=
medauthorizer|SYNTHETIC M08 order authorizer|$MEDAUTH|$TENANT|$FACILITY|$CELL|$CLIN=
medconfigmaker|SYNTHETIC M08 M09 configuration maker|$MEDCFGMAKER|$TENANT|$FACILITY|$CELL|$CLIN=
medconfigchecker|SYNTHETIC M08 M09 configuration checker|$MEDCFGCHECK|$TENANT|$FACILITY|$CELL|$CLIN=
marnurse|SYNTHETIC M09 administering nurse|$MARNURSE|$TENANT|$FACILITY|$CELL|$CLIN=
wardnurse|SYNTHETIC ward nurse|$WARDNURSE|$TENANT|$FACILITY|$CELL|$CLIN=
marwitness|SYNTHETIC M09 dose witness|$MARWITNESS|$TENANT|$FACILITY|$CELL|$CLIN=
nurseplanner|SYNTHETIC M10 nurse planner|$NURSEPLAN|$TENANT|$FACILITY|$CELL|$CLIN=
nursechecker|SYNTHETIC M10 nursing checker|$NURSECHECK|$TENANT|$FACILITY|$CELL|$CLIN=
labordering|SYNTHETIC M11 ordering clinician|$LABORDER|$TENANT|$FACILITY|$CELL|$CLIN=
labtech|SYNTHETIC M11 laboratory technician|$LABTECH|$TENANT|$FACILITY|$CELL|$CLIN=
labverifier|SYNTHETIC M11 result verifier|$LABVERIFIER|$TENANT|$FACILITY|$CELL|$CLIN=
labconfigmaker|SYNTHETIC M11 configuration maker|$LABCFGMAKER|$TENANT|$FACILITY|$CELL|$CLIN=
labconfigchecker|SYNTHETIC M11 configuration checker|$LABCFGCHECK|$TENANT|$FACILITY|$CELL|$CLIN=
imagingorder|SYNTHETIC M12 ordering clinician|$IMGORDER|$TENANT|$FACILITY|$CELL|$CLIN=
imagingtech|SYNTHETIC M12 radiographer|$IMGTECH|$TENANT|$FACILITY|$CELL|$CLIN=
imagingreporter|SYNTHETIC M12 reporting radiologist|$IMGREPORT|$TENANT|$FACILITY|$CELL|$CLIN=
imagingverifier|SYNTHETIC M12 report verifier|$IMGVERIFY|$TENANT|$FACILITY|$CELL|$CLIN=
imagingconfigmaker|SYNTHETIC M12 configuration maker|$IMGCFGMAKER|$TENANT|$FACILITY|$CELL|$CLIN=
imagingconfigchecker|SYNTHETIC M12 configuration checker|$IMGCFGCHECK|$TENANT|$FACILITY|$CELL|$CLIN=
pharmtech|SYNTHETIC M13 pharmacy technician|$PHARMTECH|$TENANT|$FACILITY|$CELL|$PHARM=pharmacy.read,pharmacy.reserve,pharmacy.stock.propose,pharmacy.config.propose
pharmacist|SYNTHETIC M13 pharmacist|$PHARMACIST|$TENANT|$FACILITY|$CELL|$PHARM=pharmacy.read,pharmacy.dispense,pharmacy.exception.resolve,pharmacy.reserve,allergy:read,m22:read,pharmacy.stock.propose,pharmacy.stock.approve,medication:release:request,medication:release:consume,medication:release:read,medication:release:confirm;$CLIN=
labtechbench|SYNTHETIC M11 bench technician without facility access|$LABTECHBENCH|$TENANT|$FACILITY|$CELL|$CLIN=
pharmacistdenied|SYNTHETIC M13 pharmacist without clinical facility access|$PHARMDENIED|$TENANT|$FACILITY|$CELL|$PHARM=pharmacy.read;$CLIN=
evidencerequester|SYNTHETIC evidence requester|$EVREQ|$TENANT|$FACILITY|$CELL|$OPS=$EVR
evidenceissuer|SYNTHETIC evidence issuer|$EVISSUE|$TENANT|$FACILITY|$CELL|$OPS=$EVI
surgeon|SYNTHETIC M14 theatre clinician|$SURGEON|$TENANT|$FACILITY|$CELL|$OPS=$SURGP;$CLIN=
surgeryconfig|SYNTHETIC M14 configuration approver|$SURGCFG|$TENANT|$FACILITY|$CELL|$OPS=$SURGCP
bloodbanktech|SYNTHETIC M15 blood bank technician|$BBTECH|$TENANT|$FACILITY|$CELL|$OPS=$BBP
bloodbankreview|SYNTHETIC M15 blood bank reviewer|$BBREVIEW|$TENANT|$FACILITY|$CELL|$OPS=$BBR
cashier|SYNTHETIC M19 billing officer|$CASHIER|$TENANT|$FACILITY|$CELL|$OPS=$BILLP
billingapprover|SYNTHETIC M19 billing approver|$BILLAPPROVER|$TENANT|$FACILITY|$CELL|$OPS=$BILLA
devicetech|SYNTHETIC M36 device technician|$DEVTECH|$TENANT|$FACILITY|$CELL|$OPS=$DEVP
deviceapprover|SYNTHETIC M36 device approver|$DEVAPPROVER|$TENANT|$FACILITY|$CELL|$OPS=$DEVA
claimsofficer|SYNTHETIC M20 claims officer|$CLAIMS|$TENANT|$FACILITY|$CELL|medicuria-synthetic-insurance=$CLAIMP
claimsreviewer|SYNTHETIC M20 adjudication reviewer|$CLAIMCHECK|$TENANT|$FACILITY|$CELL|medicuria-synthetic-insurance=$CLAIMR
specialtyclinician|SYNTHETIC M17 specialty clinician|$SPECCLIN|$TENANT|$FACILITY|$CELL|medicuria-synthetic-specialty=$SPECP
specialtyconfig|SYNTHETIC M17 configuration approver|$SPECCFG|$TENANT|$FACILITY|$CELL|medicuria-synthetic-specialty=$SPECC
pharmacychecker|SYNTHETIC M13 stock and configuration checker|$PHARMCHECK|$TENANT|$FACILITY|$CELL|$PHARM=pharmacy.read,pharmacy.stock.approve,pharmacy.config.review,pharmacy.substitution.approve
billing|SYNTHETIC billing officer|$BILLING|$TENANT|$FACILITY|$CELL|medicuria-synthetic-operations=m19:read,m19:invoice,m19:capture
hrmanager|SYNTHETIC HR manager|$HRMANAGER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-hr=m24:staff_read,m24:leave_read,m24:leave_decide,m24:roster_read,m24:roster_review
storekeeper|SYNTHETIC storekeeper|$STOREKEEPER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-operations=m22:read,m22:receive,m22:issue,m22:transfer,m22:count
facilities|SYNTHETIC facilities technician|$FACILITIES|$TENANT|$FACILITY|$CELL|medicuria-synthetic-operations=m23:read,m23:maintenance
driver|SYNTHETIC transport driver|$DRIVER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-operations=m25:read,m25:track,m25:respond,m25:arrive,m25:complete
dietitian|SYNTHETIC dietitian|$DIETITIAN|$TENANT|$FACILITY|$CELL|medicuria-synthetic-nutrition=m26:order_read,m26:worklist_read,m26:order_prescribe
mortuary|SYNTHETIC mortuary attendant|$MORTUARY|$TENANT|$FACILITY|$CELL|medicuria-synthetic-operations=m27:read,m27:identify,m27:store,m27:transfer
itadmin|SYNTHETIC platform administrator|$ITADMIN|$TENANT|$FACILITY|$CELL|medicuria-synthetic-reliability=m40:health_read,m40:telemetry_read,m40:backup_read,m40:recovery_read,m40:policy_manage,m40:server_health_read,m40:backup_destination_manage;medicuria-synthetic-operations=m37:inbox
auditor|SYNTHETIC auditor|$AUDITOR|$TENANT|$FACILITY|$CELL|medicuria-synthetic-audit=m34:read,m34:search,m34:timeline
patient|SYNTHETIC patient|$PORTALACCT|$TENANT|$FACILITY|$CELL|medicuria-synthetic-portal=patient.self
offlineoperator|SYNTHETIC M38 mobile device operator|$OFFLINEOP|$TENANT|$FACILITY|$CELL|medicuria-synthetic-offline=m38:device_manage,m38:sync_read,m38:sync_submit
deviceverifier|SYNTHETIC M38 independent device verifier|$DEVICEVERIFIER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-offline=m38:device_manage,m38:sync_read
portalpatient|SYNTHETIC patient (mobile portal)|$PORTALPATIENT|$TENANT|$FACILITY|$CELL|medicuria-synthetic-portal=
procurementapprover|SYNTHETIC M21 purchase approver|$PROCAPPROVER|$TENANT|$FACILITY|$CELL|$OPS=m21:read,m21:approve,m21:match
procurementbuyer|SYNTHETIC M21 buyer and goods receiver|$PROCBUYER|$TENANT|$FACILITY|$CELL|$OPS=m21:read,m21:order,m21:receive
storesclerk|SYNTHETIC M22 stores clerk|$STORESCLERK|$TENANT|$FACILITY|$CELL|$OPS=m22:read,m22:create,m22:receive,m22:issue,m22:transfer,m22:count,m22:reserve,m22:return
storesapprover|SYNTHETIC M22 stores approver|$STORESAPPROVER|$TENANT|$FACILITY|$CELL|$OPS=m22:read,m22:approve,m22:release,m22:adjust
assetofficer|SYNTHETIC M23 asset officer|$ASSETOFFICER|$TENANT|$FACILITY|$CELL|$OPS=m23:read,m23:create,m23:maintenance,m23:return
assetapprover|SYNTHETIC M23 commissioning and retirement approver|$ASSETAPPROVER|$TENANT|$FACILITY|$CELL|$OPS=m23:read,m23:commission,m23:activate,m23:retire
dispatcher|SYNTHETIC M25 transport dispatcher|$DISPATCHER|$TENANT|$FACILITY|$CELL|$OPS=m25:read,m25:create,m25:assign
mortuaryintake|SYNTHETIC M27 mortuary intake officer|$MORTINTAKE|$TENANT|$FACILITY|$CELL|$OPS=m27:read,m27:intake,m27:identify,m27:store,m27:transfer
mortuaryreviewer|SYNTHETIC M27 release reviewer|$MORTREVIEW|$TENANT|$FACILITY|$CELL|$OPS=m27:read,m27:review
mortuaryauthorizer|SYNTHETIC M27 release authorizer|$MORTAUTH|$TENANT|$FACILITY|$CELL|$OPS=m27:read,m27:authorize
mortuaryhandover|SYNTHETIC M27 handover officer|$MORTHANDOVER|$TENANT|$FACILITY|$CELL|$OPS=m27:read,m27:handover
mortuarycustody|SYNTHETIC M27 custody receiver and witness|$MORTCUSTODY|$TENANT|$FACILITY|$CELL|$OPS=m27:read,m27:custody_receive
hrofficer|SYNTHETIC M24 HR officer|$HROFFICER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-hr=m24:staff_read,m24:staff_manage,m24:contract_manage,m24:roster_read,m24:roster_manage,m24:leave_read,m24:leave_request
hrapprover|SYNTHETIC M24 HR approver|$HRAPPROVER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-hr=m24:staff_read,m24:staff_approve,m24:contract_approve,m24:roster_read,m24:roster_review,m24:leave_read,m24:leave_decide
dietplanner|SYNTHETIC M26 diet planner|$DIETPLANNER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-nutrition=m26:worklist_read,m26:order_read,m26:order_prescribe,m26:order_amend,m26:order_cancel,m26:plan_manage,m26:subst_propose
dietchecker|SYNTHETIC M26 diet order checker|$DIETCHECKER|$TENANT|$FACILITY|$CELL|medicuria-synthetic-nutrition=m26:worklist_read,m26:order_read,m26:order_approve,m26:plan_release,m26:subst_decide,m26:dispatch_approve
kitchen|SYNTHETIC M26 kitchen and delivery|$KITCHEN|$TENANT|$FACILITY|$CELL|medicuria-synthetic-nutrition=m26:worklist_read,m26:order_read,m26:prep_record,m26:delivery_read,m26:delivery_record,m26:ack_record
PERS
# Personas from init/personas.catalog, one uuid each; existing rows reuse the actors above. operations-audience personas get a workforce grant in seed.sh.
: > "$OUT/seed/ops_roster.txt"
grep -v '^#' /init/personas.catalog | while IFS='|' read -r module key label audience perms; do
  [ "$audience" != existing ] || continue
  grep -q "^$key|" "$OUT/issuer/personas.txt" && continue
  sub=$(uuid)
  printf '%s|%s|%s|%s|%s|%s|medicuria-synthetic-%s=%s\n' "$key" "$label" "$sub" "$TENANT" "$FACILITY" "$CELL" "$audience" "$perms" >> "$OUT/issuer/personas.txt"
  if [ "$audience" = operations ]; then printf '%s %s\n' "$sub" "$perms" >> "$OUT/seed/ops_roster.txt"; fi
done
# Consultation points (M03): the M29 organisation administrator also manages them in clinical-core. No patient capability or scope.
ORGEDITOR=$(grep '^orgeditor|' "$OUT/issuer/personas.txt" | cut -d'|' -f3)
if [ -n "$ORGEDITOR" ]; then sed -i "/^orgeditor|/ s|\$|;medicuria-synthetic-clinical=|" "$OUT/issuer/personas.txt"; fi
# The facility administrator keeps the hospital stock list (national medicine reference picker, M30-S02).
if [ -n "$ORGEDITOR" ]; then sed -i "/^orgeditor|/ s|\$|;medicuria-synthetic-content=m30:stocklist_manage|" "$OUT/issuer/personas.txt"; fi
# Ordering clinicians read the imaging examinations their hospital offers (M30 catalogue, read-only).
sed -i "/^imagingorder|/ s|\$|;medicuria-synthetic-content=m30:catalogue_read|; /^clinician|/ s|\$|;medicuria-synthetic-content=m30:catalogue_read|; /^labconfigmaker|/ s|\$|;medicuria-synthetic-content=m30:catalogue_read|; /^scheduler|/ s|\$|;medicuria-synthetic-content=m30:catalogue_read|; /^hrmanager|/ s|\$|;medicuria-synthetic-content=m30:catalogue_read|; /^hrofficer|/ s|\$|;medicuria-synthetic-content=m30:catalogue_read|; /^billingconfigmaker|/ s|\$|;medicuria-synthetic-content=m30:catalogue_read|" "$OUT/issuer/personas.txt"
# Public native clients of the two Expo apps: id|exact redirect|service audiences. They hold no secret, so the audience list is their only privilege boundary.
# Staff app: offline sync, and HR for its own gate scan and workday (M24 Attendance). Patient app: portal and offline sync.
# The production issuer registers the same two clients from deploy/production/oidc/mobile_clients.template.
cat > "$OUT/issuer/mobile_clients" <<MOBILE
medicuria-synthetic-staff-mobile|com.medicuria.staff://oauth/callback|medicuria-synthetic-offline,medicuria-synthetic-hr
medicuria-synthetic-patient-mobile|com.medicuria.patient://oauth/callback|medicuria-synthetic-portal,medicuria-synthetic-offline
MOBILE
cat >> "$OUT/clinical-core/roster.txt" <<EOF2
grant.3.actor=$TRIAGE
grant.3.tenant=$TENANT
grant.3.facility=$FACILITY
grant.3.capabilities=triage:read,triage:intake,triage:emergency-intake,triage:queue,triage:assess,triage:sign,triage:handover,patient:view,patient:read,patient:register,patient:identity-review,facility:view
grant.3.patients=$CARE_SCOPE
grant.3.facilityActive=true
grant.3.shiftActive=true
grant.3.revoked=false
grant.4.actor=$CLINICIAN
grant.4.tenant=$TENANT
grant.4.facility=$FACILITY
grant.4.capabilities=patient:read,patient:view,facility:view,encounter.read,encounter.worklist,bed:read,encounter.write,note.read,note.write,observation.read,observation.write,diagnosis:read,diagnosis:record,diagnosis:correct,lab:read,lab:critical_ack,medication:read,triage:read
grant.4.patients=$CARE_SCOPE
grant.4.facilityActive=true
grant.4.shiftActive=true
grant.4.revoked=false
grant.2.actor=$WARD
grant.2.tenant=$TENANT
grant.2.facility=$FACILITY
grant.2.capabilities=bed:read,bed:manage,bed:assign,adt:consent:record,encounter.read,encounter.provision,encounter.worklist,patient:read,patient:view,facility:view
grant.2.patients=$CARE_SCOPE
grant.2.facilityActive=true
grant.2.shiftActive=true
grant.2.revoked=false
grant.5.actor=$WARDMGR
grant.5.tenant=$TENANT
grant.5.facility=$FACILITY
grant.5.capabilities=bed:read,bed:manage,nursing_assignment:manage,facility:view
grant.5.patients=
grant.5.facilityActive=true
grant.5.shiftActive=true
grant.5.revoked=false
grant.6.actor=$ADMITAPPROVER
grant.6.tenant=$TENANT
grant.6.facility=$FACILITY
grant.6.capabilities=encounter.write,encounter.read,encounter.worklist,encounter.admission.approve,patient:read,patient:view,facility:view
grant.6.patients=$CARE_SCOPE
grant.6.facilityActive=true
grant.6.shiftActive=true
grant.6.revoked=false
EOF2
if [ -n "$ORGEDITOR" ]; then
  cat >> "$OUT/clinical-core/roster.txt" <<EOF2
grant.90.actor=$ORGEDITOR
grant.90.tenant=$TENANT
grant.90.facility=$FACILITY
grant.90.capabilities=consultation:manage,triage:read,facility:view
grant.90.patients=
grant.90.facilityActive=true
grant.90.shiftActive=true
grant.90.revoked=false
EOF2
fi
# M03 arrivals: the gate attendant also registers arriving patients and gives them the day's queue number (consultation:arrival). No patient scope:
# a gate registration holds the name the person gives until triage confirms the identity.
GATEATTENDANT=$(grep '^gateattendant|' "$OUT/issuer/personas.txt" | cut -d'|' -f3)
if [ -n "$GATEATTENDANT" ]; then
  sed -i "/^gateattendant|/ s|\$|;medicuria-synthetic-clinical=|" "$OUT/issuer/personas.txt"
  cat >> "$OUT/clinical-core/roster.txt" <<EOF2
grant.91.actor=$GATEATTENDANT
grant.91.tenant=$TENANT
grant.91.facility=$FACILITY
grant.91.capabilities=consultation:arrival,facility:view
grant.91.patients=
grant.91.facilityActive=true
grant.91.shiftActive=true
grant.91.revoked=false
EOF2
fi
# M03 calling (V490): the waiting-room display account reads the called numbers and doors of a point (consultation:display). No patient
# capability and no patient scope: the display never shows a name. It signs in from the issuer's account list and opens /queue-display?point=<id>.
QUEUEDISPLAY=$(grep '^queuedisplay|' "$OUT/issuer/personas.txt" | cut -d'|' -f3)
if [ -n "$QUEUEDISPLAY" ]; then
  cat >> "$OUT/clinical-core/roster.txt" <<EOF2
grant.92.actor=$QUEUEDISPLAY
grant.92.tenant=$TENANT
grant.92.facility=$FACILITY
grant.92.capabilities=consultation:display,facility:view
grant.92.patients=
grant.92.facilityActive=true
grant.92.shiftActive=true
grant.92.revoked=false
EOF2
fi
# M03 arrivals (V484): QR self-registration at a consultation point runs as this configured identity (tenant, facility, actor; no capability and
# no patient). The synthetic composition root has no configured tenant, so it is named too. Queue numbers restart at midnight hospital time.
# MEDICURIA_FACILITY_TIME_ZONE is the deployment's zone until the hospital sets its own (facility setting m02.facilityTimeZone); the demo default
# is the pilot hospital's zone and another one can be given to this script. The value was called MEDICURIA_M03_SERVICE_DAY_ZONE before.
SELFCHECKIN=$(uuid)
cat >> "$OUT/clinical-core/service.env" <<EOF2
export MEDICURIA_M03_SELF_CHECKIN_ACTOR_ID='$SELFCHECKIN'
export MEDICURIA_M03_SELF_CHECKIN_FACILITY_ID='$FACILITY'
export MEDICURIA_M03_SELF_CHECKIN_TENANT_ID='$TENANT'
export MEDICURIA_FACILITY_TIME_ZONE='${MEDICURIA_FACILITY_TIME_ZONE:-Africa/Douala}'
EOF2
# M07-M12 roster grants, one line per persona: actor|patient scope (P = the synthetic patient, empty = none)|capabilities. No capability grants a clinical rule or governed value.
n=7
while IFS='|' read -r who scope caps; do
  [ -n "$who" ] || continue
  pats=; [ "$scope" = P ] && pats=$CARE_SCOPE
  {
    printf 'grant.%s.actor=%s\ngrant.%s.tenant=%s\ngrant.%s.facility=%s\n' "$n" "$who" "$n" "$TENANT" "$n" "$FACILITY"
    printf 'grant.%s.capabilities=%s,patient:read,patient:view,facility:view\ngrant.%s.patients=%s\n' "$n" "$caps" "$n" "$pats"
    printf 'grant.%s.facilityActive=true\ngrant.%s.shiftActive=true\ngrant.%s.revoked=false\n' "$n" "$n" "$n"
  } >> "$OUT/clinical-core/roster.txt"
  n=$((n+1))
done <<EOF3
$SCHEDULER||patient:identity-proof
$IDENTITYADMIN||patient:identity-settings
$CREDREC||authority:read,authority:record
$CREDVER||authority:read,authority:verify
$ALLERGYREC|P|allergy:read,allergy:record,allergy:assess,allergy:correct,allergy:reconcile
$ALLERGYCHK|P|allergy:read,allergy:reconcile:check
$PRESCRIBER|P|allergy:read,medication:read,medication:prescribe,medication:assess,medication:reconcile,medication:lifecycle
$MEDAUTH|P|allergy:read,medication:read,medication:authorize,medication:override,medication:order:check,medication:reconcile:check,medication:dose:issue
$MEDCFGMAKER||medication:read,medication:config:propose,medication:policy:propose,safety:config:propose
$MEDCFGCHECK||medication:read,medication:config:approve,medication:policy:approve,safety:config:approve
$MARNURSE|P|allergy:read,medication:read,medication:check,medication:administer,medication:correct,medication:dose:outcome
$MARWITNESS|P|allergy:read,medication:read,medication:witness
$WARDNURSE|P|bed:read,encounter.read,encounter.worklist,observation.read,observation.write,allergy:read,medication:read,medication:check,medication:administer,medication:dose:outcome,nursing_plan:read,nursing_task:read,nursing_task:perform,nursing_handover:read,nursing_handover:acknowledge
$NURSEPLAN|P|nursing_plan:read,nursing_plan:write,nursing_plan:publish,nursing_task:read,nursing_task:create,nursing_task:assign,nursing_task:perform,nursing_handover:read,nursing_handover:submit,nursing_policy:read,nursing_policy:propose
$NURSECHECK|P|nursing_plan:read,nursing_plan:review,nursing_plan:close,nursing_task:read,nursing_task:verify,nursing_task:escalate,nursing_task:cancel,nursing_handover:read,nursing_handover:acknowledge,nursing_policy:read,nursing_policy:review
$LABORDER|P|lab:read,lab:order,lab:critical_ack
$LABTECH|P|lab:read,lab:facility,lab:specimen,lab:result_enter,lab:result_submit
$LABTECHBENCH||lab:read,lab:specimen,lab:result_enter,lab:result_submit
$LABVERIFIER|P|lab:read,lab:facility,lab:verify,lab:release,lab:amend,lab:critical_sweep
$LABCFGMAKER||lab:read,lab:config_propose
$LABCFGCHECK||lab:read,lab:config_review
$IMGORDER|P|imaging:read,imaging:request,imaging:schedule,imaging:cancel,encounter.read,encounter.worklist
$IMGTECH|P|imaging:read,imaging:acquire,imaging:pacs-launch
$IMGREPORT|P|imaging:read,imaging:report,imaging:screening-review
$IMGVERIFY|P|imaging:read,imaging:verify
$IMGCFGMAKER||imaging:read,imaging:config-draft
$IMGCFGCHECK||imaging:read,imaging:config-approve
$PHARMACIST||medication:read,medication:facility,medication:release:request,medication:release:consume,medication:release:read,medication:release:confirm
$PHARMDENIED||medication:read,medication:release:read
$SURGEON|P|encounter.read,encounter.worklist,note.read,note.write,note.sign,observation.read,diagnosis:read,diagnosis:record,lab:read,medication:read,allergy:read
EOF3
if [ "${MEDICURIA_M05_TEST_CHARTER:-0}" = 1 ]; then
  # Only the private M05 browser job requests this separate, single-patient clinician.
  chart_actor=$(uuid)
  printf 'chartclinician|SYNTHETIC CI charting clinician|%s|%s|%s|%s|%s=\n' "$chart_actor" "$TENANT" "$FACILITY" "$CELL" "$CLIN" >> "$OUT/issuer/personas.txt"
  cat >> "$OUT/clinical-core/roster.txt" <<EOF
grant.$n.actor=$chart_actor
grant.$n.tenant=$TENANT
grant.$n.facility=$FACILITY
grant.$n.capabilities=patient:read,patient:view,facility:view,encounter.worklist,encounter.read,encounter.write,note.read,note.write,diagnosis:read
grant.$n.patients=$CARE_SCOPE
grant.$n.facilityActive=true
grant.$n.shiftActive=true
grant.$n.revoked=false
EOF
fi
# Non-secret actor ids the browser journey needs to name the ward clerk in a ward grant.
printf 'WARD=%s\n' "$WARD" > "$OUT/db/e2e_ids.env"

# Non-privileged helper roles the migrations grant to. They get a random password nobody receives.
for role in medicuria_nutrition_dispatcher medicuria_schedule_dispatcher; do
  printf '%s %s\n' "$role" "$(hex)"
done > "$OUT/db/helper_roles"
# clinical-core indexes patients for name search under this role alone (R030), so it receives the password.
INDEXER_PW=$(hex)
printf 'medicuria_lookup_indexer %s\n' "$INDEXER_PW" >> "$OUT/db/helper_roles"
printf "export MEDICURIA_TEST_LOOKUP_INDEXER_DB_PASSWORD='%s'\n" "$INDEXER_PW" >> "$OUT/clinical-core/service.env"
# The bed projection and the laboratory alert relay sign in as the dispatcher, so clinical-core starts both by itself.
OUTBOX_PW=$(hex)
printf 'medicuria_outbox_dispatcher %s\n' "$OUTBOX_PW" >> "$OUT/db/helper_roles"
printf "export MEDICURIA_OUTBOX_DB_PASSWORD='%s'\n" "$OUTBOX_PW" >> "$OUT/clinical-core/service.env"
# M07 to M26 delivery: its own restricted login, its own secrets, and the single consent policy line it may use. SYNTHETIC policy codes only.
RELAY_PW=$(hex)
printf 'medicuria_nutrition_relay %s\n' "$RELAY_PW" >> "$OUT/db/helper_roles"
mkdir -p "$OUT/m07-nutrition-delivery"
cp "$TMP/truststore.p12" "$TMP/ca.pem" "$OUT/m07-nutrition-delivery/"
printf '%s' "$RELAY_PW" > "$OUT/m07-nutrition-delivery/db_password"
printf '%s' "$NUTRIWRITER_SECRET" > "$OUT/m07-nutrition-delivery/writer_client_secret"
printf '%s' "$NUTRI_M32_SECRET" > "$OUT/m07-nutrition-delivery/m32_client_secret"
printf 'allergy:feed|SYNTHETIC_E2E_CARE|SYNTHETIC_CARE_TEAM|READ\n' > "$OUT/m07-nutrition-delivery/m32_policy.txt"
{
  printf "export JAVA_OPTS='%s -Djavax.net.ssl.trustStore=/run/medicuria/truststore.p12 -Djavax.net.ssl.trustStoreType=PKCS12 -Djavax.net.ssl.trustStorePassword=%s'\n" "$JAVA_OPTS_COMMON" "$TRUST_PASS"
  printf "export MEDICURIA_NUTRITION_RELAY_CELL='%s' MEDICURIA_NUTRITION_RELAY_TENANT='%s' MEDICURIA_NUTRITION_RELAY_FACILITY='%s' MEDICURIA_NUTRITION_RELAY_WRITER_ACTOR='%s'\n" "$CELL" "$TENANT" "$FACILITY" "$NUTRIWRITER"
} > "$OUT/m07-nutrition-delivery/service.env"
# The evidence issuer signs in with its own credential, so only operations-core can use it.
ISSUER_PW=$(hex)
printf 'medicuria_operations_evidence_issuer %s\n' "$ISSUER_PW" >> "$OUT/db/helper_roles"
printf "export MEDICURIA_OPS_EVIDENCE_ISSUER_PASSWORD='%s'\n" "$ISSUER_PW" >> "$OUT/operations-core/service.env"
# M16 and M32 evidence issuer logins exist so their R001 overlays apply. Neither service is given the credential here, so both refuse issuance.
printf 'medicuria_referral_evidence_issuer %s\n' "$(hex)" >> "$OUT/db/helper_roles"
printf 'medicuria_privacy_evidence_issuer %s\n' "$(hex)" >> "$OUT/db/helper_roles"

. /init/source-db.sh
pw_for() { awk -v db="$1" '$1==db {print $3}' "$OUT/db/role_passwords"; }
AUDIT_READER_PW=$(hex); FEED_READER_PW=$(hex); M13_READER_PW=$(hex)
{ printf 'medicuria_audit_relay_reader %s\n' "$AUDIT_READER_PW"; printf 'medicuria_analytics_feed_reader %s\n' "$FEED_READER_PW"; printf 'medicuria_m13_feed_reader %s\n' "$M13_READER_PW"; } >> "$OUT/db/helper_roles"

# M19 automatic charge capture: a read-only login (NOSUPERUSER NOBYPASSRLS, created by db-init with the other helper logins) that reads billable services from the
# clinical and pharmacy databases through the grants in services/operations-core/db/source-authority. Random per stack; only operations-core receives it.
# MEDICURIA_M19_CAPTURE_FROM is the moment this stack was created: nothing earlier is billed. The database addresses and login name are in compose.yaml.
M19_CAPTURE_PW=$(hex)
printf 'medicuria_m19_capture_reader %s\n' "$M19_CAPTURE_PW" >> "$OUT/db/helper_roles"
printf "export MEDICURIA_M19_CAPTURE_CELL='%s' MEDICURIA_M19_CAPTURE_TENANT='%s' MEDICURIA_M19_CAPTURE_FACILITY='%s' MEDICURIA_M19_CAPTURE_FROM='%s' MEDICURIA_M19_CAPTURE_DB_PASSWORD='%s'\n" \
  "$CELL" "$TENANT" "$FACILITY" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$M19_CAPTURE_PW" >> "$OUT/operations-core/service.env"

# audit-relay: Ed25519 evidence key generated per stack (never committed), one reader connection per registered source.
mkdir -p "$OUT/audit-relay"
openssl genpkey -algorithm ed25519 -out "$OUT/audit-relay/signing.pk8"
printf '%s' "$AUDIT_RELAY_SECRET" > "$OUT/audit-relay/client_secret"
pw_for audit_relay_synthetic_test > "$OUT/audit-relay/db_password"
printf '%s' "$AUDIT_READER_PW" > "$OUT/audit-relay/reader_password"
{
  printf '{"scopes":[{"cell":"%s","facility":"%s","tenant":"%s"}],' "$CELL" "$FACILITY" "$TENANT"
  printf '"relayDatabase":{"jdbcUrl":"jdbc:postgresql://postgres:5432/audit_relay_synthetic_test","username":"medicuria_audit_relay_runtime","passwordFile":"/run/medicuria/db_password"},'
  printf '"token":{"endpoint":"%s/token","clientId":"medicuria-synthetic-audit-relay","clientSecretFile":"/run/medicuria/client_secret","audience":"medicuria-synthetic-audit"},' "$ISSUER"
  printf '"signing":{"keyId":"synthetic-audit-relay-1","privateKeyFile":"/run/medicuria/signing.pk8"},"auditBaseUrl":"http://audit-core:8097","sources":['
  sep=
  for pair in $(sed -n 's/.*"key": *"\([^"]*\)".*"service": *"\([^"]*\)".*/\1|\2/p' /services/audit-relay/config/sources.json); do
    database=$(db_for_service "${pair#*|}") || exit 1
    printf '%s{"key":"%s","jdbcUrl":"jdbc:postgresql://postgres:5432/%s","username":"medicuria_audit_relay_reader","passwordFile":"/run/medicuria/reader_password"}' "$sep" "${pair%|*}" "$database"
    sep=,
  done
  printf ']}'
} > "$OUT/audit-relay/relay.json"

# The analytics worker obtains its own short-lived facility credential from the synthetic HTTPS issuer.
mkdir -p "$OUT/analytics-feed"
printf '%s' "$ANALYTICS_FEED_SECRET" > "$OUT/analytics-feed/client_secret"
pw_for analytics_feed_synthetic_test > "$OUT/analytics-feed/db_password"
printf '%s' "$FEED_READER_PW" > "$OUT/analytics-feed/reader_password"
{
  printf '{"scopes":[{"cell":"%s","facility":"%s"}],"analyticsBaseUrl":"http://analytics-core:8098",' "$CELL" "$FACILITY"
  printf '"feedDatabase":{"jdbcUrl":"jdbc:postgresql://postgres:5432/analytics_feed_synthetic_test","username":"medicuria_analytics_feed_runtime","passwordFile":"/run/medicuria/db_password"},'
  printf '"token":{"endpoint":"%s/token","clientId":"medicuria-synthetic-analytics-feed","clientSecretFile":"/run/medicuria/client_secret","audience":"medicuria-synthetic-analytics"},"sources":[' "$ISSUER"
  sep=
  for pair in $(sed -n 's/.*"key": *"\([^"]*\)".*"table": *"\([^".]*\)\..*/\1|\2/p' /services/analytics-feed/config/feed-sources.json); do
    database=$(db_for_schema "${pair#*|}") || exit 1
    printf '%s{"key":"%s","jdbcUrl":"jdbc:postgresql://postgres:5432/%s","username":"medicuria_analytics_feed_reader","passwordFile":"/run/medicuria/reader_password"}' "$sep" "${pair%|*}" "$database"
    sep=,
  done
  printf ']}'
} > "$OUT/analytics-feed/feed.json"
# M13 feed relay: idles while the gate is closed; this config applies only once the module is authorized.
mkdir -p "$OUT/m13-feed-relay"
printf 'export JAVA_OPTS='"'"'%s -Djavax.net.ssl.trustStore=/run/medicuria/truststore.p12 -Djavax.net.ssl.trustStoreType=PKCS12 -Djavax.net.ssl.trustStorePassword=%s'"'"'\n' "$JAVA_OPTS_COMMON" "$TRUST_PASS" > "$OUT/m13-feed-relay/service.env"
cp "$TMP/truststore.p12" "$OUT/m13-feed-relay/truststore.p12"
printf '%s' "$M13_FEED_SECRET" > "$OUT/m13-feed-relay/client_secret"
pw_for pharmacy_synthetic_test > "$OUT/m13-feed-relay/pharmacy_password"
printf '%s' "$M13_READER_PW" > "$OUT/m13-feed-relay/reader_password"
printf '{"scopes":[{"cell":"%s","tenant":"%s","facility":"%s"}],"pharmacyBaseUrl":"https://pharmacy-api-synthetic.test:8443","pharmacyDatabase":{"jdbcUrl":"jdbc:postgresql://postgres:5432/pharmacy_synthetic_test","username":"medicuria_pharmacy_runtime","passwordFile":"/run/medicuria/pharmacy_password"},"sourceDatabase":{"jdbcUrl":"jdbc:postgresql://postgres:5432/clinical_synthetic_test","username":"medicuria_m13_feed_reader","passwordFile":"/run/medicuria/reader_password"},"token":{"endpoint":"%s/token","clientId":"medicuria-synthetic-m13-feed","clientSecretFile":"/run/medicuria/client_secret","audience":"medicuria-synthetic-pharmacy"}}' "$CELL" "$TENANT" "$FACILITY" "$ISSUER" > "$OUT/m13-feed-relay/relay.json"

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
printf 'DEMO_PATIENTS=%s\n' "$DEMO_PATIENTS" >> "$OUT/seed/ids.env"
printf 'BILLING=%s\nSTOREKEEPER=%s\nFACILITIES=%s\nDRIVER=%s\nMORTUARY=%s\nPORTALACCT=%s\n' "$BILLING" "$STOREKEEPER" "$FACILITIES" "$DRIVER" "$MORTUARY" "$PORTALACCT" >> "$OUT/seed/ids.env"
printf 'LABVERIFIER=%s\nSTORESCLERK=%s\nASSETOFFICER=%s\nNUTRIWRITER=%s\n' "$LABVERIFIER" "$STORESCLERK" "$ASSETOFFICER" "$NUTRIWRITER" >> "$OUT/seed/ids.env"
printf 'CONSULT_TRIAGE=%s\nCONSULT_CLINICIAN=%s\nCONSULT_WARDNURSE=%s\n' "$TRIAGE" "$CLINICIAN" "$WARDNURSE" >> "$OUT/seed/ids.env"
# The portal staff who check and open the demo patient's portal account (seed.sh runs init/activate-demo-portal.sh).
sh /init/portal-activation-env.sh "$OUT"
# actor|permissions: workforce_grants the seed writes. BFF and M20 tokens are a subset of these.
cat > "$OUT/seed/ops_grants.txt" <<EOG
$EVREQ|$EVR
$EVISSUE|$EVI
$SURGEON|$SURGP
$SURGCFG|$SURGCP
$BBTECH|$BBP
$BBREVIEW|$BBR
$CASHIER|$BILLP
$BILLAPPROVER|$BILLA
$DEVTECH|$DEVP
$DEVAPPROVER|$DEVA
$BILLINGSVC|m19:read,m19:payer
$CLINICIAN|m37:inbox
$ITADMIN|m37:inbox
$LABALERT|m37:create
$OHNNOTICE|m37:create
$BACKUPNOTICE|m37:create
$M06DEVICES|m36:read
$M06ALERTS|m37:create
$CLEARANCESVC|m19:clearance_read
$STORESCLERK|$STOREP
$ASSETOFFICER|$ASSETP
$MORTINTAKE|$MORTI
$PROCAPPROVER|$PROCAP
$PROCBUYER|$PROCBUY
$STORESAPPROVER|$STOREA
$ASSETAPPROVER|$ASSETA
$DISPATCHER|$DISPP
$MORTREVIEW|$MORTR
$MORTAUTH|$MORTA
$MORTHANDOVER|$MORTH
$MORTCUSTODY|$MORTC
EOG
printf '%s' "$ADMIN" > "$OUT/seed/postgres_password"

cat > "$OUT/probe/ids.env" <<EOF
ACTOR=$ACTOR
TENANT=$TENANT
FACILITY=$FACILITY
PATIENT=$PATIENT
KID=$KID
DEMO_PATIENTS=$DEMO_PATIENTS
CLINICIAN=$CLINICIAN
WARD=$WARD
WARDMGR=$WARDMGR
ADMITAPPROVER=$ADMITAPPROVER
MEDCFGMAKER=$MEDCFGMAKER
MEDCFGCHECK=$MEDCFGCHECK
EOF

# SYNTHETIC M37 role routing (compose.e2e.yaml). The M37 seed signs in as two catalog personas (routeproposer, routeactivator): an issuer
# client per persona carries that persona's own actor id and permissions, so the two-person rule is met by two people, as in M37-S03.
# The M02 seed principal creates the demo resource, its staff map and the roster shifts; the roster reader gives operations-core its m02:read token.
persona_sub() { grep "^$1|" "$OUT/issuer/personas.txt" | head -n1 | cut -d'|' -f3; }
ROUTEPROP=$(persona_sub routeproposer); ROUTEACT=$(persona_sub routeactivator); M37RECIPIENT=$(persona_sub notificationrecipient); M37APPROVER=$(persona_sub notificationapprover)
[ -n "$ROUTEPROP" ] && [ -n "$ROUTEACT" ] && [ -n "$M37RECIPIENT" ] && [ -n "$M37APPROVER" ] || { echo "M37 seed personas missing from personas.catalog" >&2; exit 1; }
M02SEED=$(uuid); M37ROSTER=$(uuid); ROUTEPROP_SECRET=$(hex); ROUTEACT_SECRET=$(hex); M02SEED_SECRET=$(hex); M37ROSTER_SECRET=$(hex)
{
  printf 'medicuria-synthetic-seed-routeproposer|%s|medicuria-synthetic-operations|%s|%s|m37:read,m37:deliver,m37:approve|%s\n' "$ROUTEPROP_SECRET" "$CELL" "$FACILITY" "$ROUTEPROP"
  printf 'medicuria-synthetic-seed-routeactivator|%s|medicuria-synthetic-operations|%s|%s|m37:read,m37:deliver,m37:activate|%s\n' "$ROUTEACT_SECRET" "$CELL" "$FACILITY" "$ROUTEACT"
  printf 'medicuria-synthetic-seed-m02|%s|medicuria-synthetic-scheduling|%s|%s|m02:read,m02:resource_write,m02:facility_settings,m02:roster_ingest|%s\n' "$M02SEED_SECRET" "$CELL" "$FACILITY" "$M02SEED"
  printf 'medicuria-synthetic-m37-roster|%s|medicuria-synthetic-scheduling|%s|%s|m02:read|%s\n' "$M37ROSTER_SECRET" "$CELL" "$FACILITY" "$M37ROSTER"
} >> "$OUT/issuer/service_clients"
mkdir -p "$OUT/m37-seed" "$OUT/m37-roster-token"
cp "$TMP/ca.pem" "$OUT/m37-seed/ca.pem"; cp "$TMP/ca.pem" "$OUT/m37-roster-token/ca.pem"
printf '{"issuer":"%s","cell":"%s","facility":"%s","proposer":{"client":"medicuria-synthetic-seed-routeproposer","secret":"%s","actor":"%s"},"activator":{"client":"medicuria-synthetic-seed-routeactivator","secret":"%s","actor":"%s"},"scheduler":{"client":"medicuria-synthetic-seed-m02","secret":"%s","actor":"%s"},"onDuty":["%s"],"escalation":"%s","admins":["%s"]}\n' \
  "$ISSUER" "$CELL" "$FACILITY" "$ROUTEPROP_SECRET" "$ROUTEPROP" "$ROUTEACT_SECRET" "$ROUTEACT" "$M02SEED_SECRET" "$M02SEED" "$M37RECIPIENT" "$M37APPROVER" "$ITADMIN" > "$OUT/m37-seed/seed.json"
printf '{"issuer":"%s","facility":"%s","client":"medicuria-synthetic-m37-roster","secret":"%s","audience":"medicuria-synthetic-scheduling"}\n' \
  "$ISSUER" "$FACILITY" "$M37ROSTER_SECRET" > "$OUT/m37-roster-token/client.json"

# SYNTHETIC M40 logical backups (compose.yaml and backup/targets.yml). Two PostgreSQL logins, random per stack and never committed:
#   medicuria_backup_reader   read only: pg_read_all_data and BYPASSRLS, so a backup holds every facility's rows. Never superuser, owns nothing.
#   medicuria_backup_restore  plain owner of the empty restore databases only. No superuser, no BYPASSRLS: FORCE RLS holds it after a restore.
# The archive key is a throw-away AES-256 key of the one synthetic facility, named <facility id>.<key reference> as BackupConfig requires.
mkdir -p "$OUT/reliability-core/backup"
BACKUP_READER_PW=$(hex); BACKUP_RESTORE_PW=$(hex)
printf '%s' "$BACKUP_READER_PW" > "$OUT/reliability-core/backup/backup-reader-password"
printf '%s' "$BACKUP_RESTORE_PW" > "$OUT/reliability-core/backup/backup-restore-password"
head -c32 /dev/urandom | base64 -w0 > "$OUT/reliability-core/backup/$FACILITY.synthetic-backup-1"
# The failover set's control interface (compose.ha.yaml): the database nodes check this password, reliability-core presents it.
FAILOVER_API_PW=$(hex)
printf '%s' "$FAILOVER_API_PW" > "$OUT/db/failover-api-password"; printf '%s' "$FAILOVER_API_PW" > "$OUT/reliability-core/backup/failover-api-password"
# Backups run without a person for the one synthetic facility (AutoBackup): "cell facility key-reference".
printf '%s %s synthetic-backup-1\n' "$CELL" "$FACILITY" > "$OUT/reliability-core/backup/auto-scopes"
printf 'medicuria_backup_reader %s\nmedicuria_backup_restore %s\n' "$BACKUP_READER_PW" "$BACKUP_RESTORE_PW" > "$OUT/db/backup_roles"
chmod 600 "$OUT/reliability-core/backup/"* "$OUT/db/backup_roles"

rm -rf "$TMP"
# Ownership per consumer: services run as uid 10001, the postgres image as uid 999.
chown -R 10001:10001 "$OUT"
chown -R 999:999 "$OUT/db" "$OUT/seed"
chown -R 1000:1000 "$OUT/web" "$OUT/tls-edge" "$OUT/m37-seed"
# m37-roster-token runs as uid 0 with every capability dropped, so it can only read files it owns.
chown -R 0:0 "$OUT/m37-roster-token"
# clinical-core reads M30, M02 and M24 as service principals (M08 content, M12 appointments, M10 shift roster). Runs after the chown above: it sets its own owners.
sh /init/clinical-peers.sh "$OUT"
# Every staff account may read the hospital's display profile (name, print identity, language, date display): the operations audience with no
# permission, which operations-core serves on the display route only. Portal accounts are skipped. Runs before the pilot roles, which keep it.
sh /init/staff-display-access.sh "$OUT"
# Every staff account maintains its own staff profile (hr-payroll-core "me" routes).
sh /init/staff-self-profile.sh "$OUT"
# Pilot roles (init/pilot-roles.catalog): the everyday jobs behind the login cards get what one person does in a small hospital. Off by default,
# so the narrow test personas the browser lanes rely on stay as they are.
if [ "${MEDICURIA_SYNTHETIC_PILOT_ROLES:-0}" = 1 ]; then sh /init/pilot-roles.sh "$OUT" /init/pilot-roles.catalog; fi
# The hospital jobs as accounts, on the same stacks that carry the pilot roles (the every-screen stacks stay as they were).
if [ "${MEDICURIA_SYNTHETIC_PILOT_ROLES:-0}" = 1 ]; then sh /init/job-accounts.sh "$OUT" /init/job-accounts.catalog; fi
# The staff phone app reaches the services through the web mobile gateway (init/mobile-gateway.sh).
sh /init/mobile-gateway.sh "$OUT" "$ISSUER"
# Round 2 and 3 service links (portal consent and scheduling clients, HR card key, public identity, M20/M16 reminder relays and their M37 routes).
sh /init/round3-links.sh "$OUT"
tune_jvm
touch "$OUT/.done"
echo "throwaway secrets generated"
