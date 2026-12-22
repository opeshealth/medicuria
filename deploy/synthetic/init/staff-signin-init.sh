#!/bin/sh
# SYNTHETIC stack only: switches the demo to staff sign-in (staff ID with password or PIN), docs/specs/SPEC-staff-id-and-pin.md slice 5.
# Run by compose.staff-signin.yaml before the issuer starts. Safe to run again: secrets already written are kept.
#  - creates the signin_synthetic_test database and its runtime role, and applies services/staff-signin/db/migration
#  - writes staff-signin/service.env and the issuer's staff_signin_* files into the secrets volume
#  - demo_personas=1 keeps the persona buttons beside staff sign-in (MEDICURIA_SYNTHETIC_DEMO_PERSONAS=0 removes them)
set -eu
S=/secrets
hex() { head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
mkdir -p "$S/staff-signin"
ISSUER=$(cat "$S/issuer/issuer_url")
case "$ISSUER" in
  */oidc) PUBLIC="${ISSUER%/oidc}/staff-signin" ;;
  *) PUBLIC="${MEDICURIA_SYNTHETIC_STAFF_SIGNIN_URL:?set MEDICURIA_SYNTHETIC_STAFF_SIGNIN_URL when the issuer is not served under /oidc}" ;;
esac
CELL=$(grep -v '^#' "$S/issuer/personas.txt" | head -1 | cut -d'|' -f6)
if [ ! -f "$S/staff-signin/service.env" ]; then
  PW=$(hex); REDEEM=$(hex)
  cat > "$S/staff-signin/service.env" <<EOF
export MEDICURIA_SIGNIN_JDBC_URL='jdbc:postgresql://postgres:5432/signin_synthetic_test?sslmode=require'
export MEDICURIA_SIGNIN_DB_USER='medicuria_signin_runtime'
export MEDICURIA_SIGNIN_DB_PASSWORD='$PW'
export MEDICURIA_SIGNIN_CELL='$CELL'
export MEDICURIA_SIGNIN_RETURN_URL='$ISSUER/staff-signin-return'
export MEDICURIA_SIGNIN_REDEEM_SECRET='$REDEEM'
export MEDICURIA_SIGNIN_TRUST_FORWARDED='1'
EOF
  printf '%s' "$REDEEM" > "$S/issuer/staff_signin_redeem_secret"
fi
# Back-channel secret shared with the web server (screen lock and PIN step-up: /internal/unlock, /internal/screen-lock-settings,
# /internal/step-up). Generated once; an existing stack gets it on its next run. Never the redeem secret, never committed.
if ! grep -q '^export MEDICURIA_SIGNIN_UNLOCK_SECRET=' "$S/staff-signin/service.env"; then
  UNLOCK=$(hex)
  echo "export MEDICURIA_SIGNIN_UNLOCK_SECRET='$UNLOCK'" >> "$S/staff-signin/service.env"
fi
UNLOCK=$(sed -n "s/^export MEDICURIA_SIGNIN_UNLOCK_SECRET='\(.*\)'$/\1/p" "$S/staff-signin/service.env")
mkdir -p "$S/web"
printf '%s' "$UNLOCK" > "$S/web/staff_signin_unlock_secret"
chown 1000:1000 "$S/web/staff_signin_unlock_secret"
chmod 400 "$S/web/staff_signin_unlock_secret"
# People who leave and new employees: the HR service's own secret, never the unlock or redeem secret. hr-signin-link.sh also runs alone (live).
# Recreate staff-signin and hr-payroll-core when it says "changed".
sh /init/hr-signin-link.sh "$S"
# clinical-core gets only the derived key that verifies a dose witness's proof (WitnessPinProof): with it, it can neither unlock a screen nor
# sign another kind of proof. Without the key the witness confirms from their own sign-in. Recreate clinical-core after the first run.
if [ -f "$S/clinical-core/service.env" ] && command -v openssl >/dev/null 2>&1; then
  W="$S/clinical-core/witness_proof_key"
  printf '%s' 'medicuria-medication-witness-v1' | openssl dgst -sha256 -hmac "$UNLOCK" -r | cut -d' ' -f1 > "$W"
  chown 10001:10001 "$W"
  chmod 400 "$W"
  [ -z "$(tail -c1 "$S/clinical-core/service.env")" ] || echo >> "$S/clinical-core/service.env"
  grep -q MEDICURIA_M09_WITNESS_PROOF_KEY_FILE "$S/clinical-core/service.env" || echo "export MEDICURIA_M09_WITNESS_PROOF_KEY_FILE='/run/medicuria/witness_proof_key'" >> "$S/clinical-core/service.env"
else
  echo "witness PIN key not written: the witness of a dose confirms from their own sign-in" >&2
fi
# pharmacy-core gets its own derived key (WitnessPin): the second person confirms a controlled medicine at the counter with staff ID and PIN.
# Without the key such a medicine cannot be handed over. Recreate staff-signin, pharmacy-core and web after the first run.
if [ -f "$S/pharmacy-core/service.env" ] && command -v openssl >/dev/null 2>&1; then
  W="$S/pharmacy-core/witness_proof_key"
  printf '%s' 'medicuria-pharmacy-witness-v1' | openssl dgst -sha256 -hmac "$UNLOCK" -r | cut -d' ' -f1 > "$W"
  chown 10001:10001 "$W"
  chmod 400 "$W"
  [ -z "$(tail -c1 "$S/pharmacy-core/service.env")" ] || echo >> "$S/pharmacy-core/service.env"
  grep -q MEDICURIA_M13_WITNESS_PROOF_KEY_FILE "$S/pharmacy-core/service.env" || echo "export MEDICURIA_M13_WITNESS_PROOF_KEY_FILE='/run/medicuria/witness_proof_key'" >> "$S/pharmacy-core/service.env"
else
  echo "pharmacy witness PIN key not written: a controlled medicine cannot be handed over at the pharmacy" >&2
fi
# Where the browser reaches the pages (the path of the public address); kept in step with it on every run.
BASE_PATH=$(printf '%s' "$PUBLIC" | sed -E 's#^https://[^/]+##')
sed -i '/MEDICURIA_SIGNIN_BASE_PATH/d' "$S/staff-signin/service.env"
echo "export MEDICURIA_SIGNIN_BASE_PATH='$BASE_PATH'" >> "$S/staff-signin/service.env"
. "$S/staff-signin/service.env"
printf '%s' "$PUBLIC" > "$S/issuer/staff_signin_url"
printf '%s' "http://staff-signin:8095" > "$S/issuer/staff_signin_internal_url"
printf '%s' "${MEDICURIA_SYNTHETIC_DEMO_PERSONAS:-1}" > "$S/issuer/demo_personas"
# Job accounts that were here on the last run and are gone now (a retired job): their sign-in is locked below. Kept in a file until it is done.
if [ -f "$S/staff-signin/personas.txt" ]; then
  grep '^job' "$S/staff-signin/personas.txt" | while IFS='|' read -r key _ sub _; do
    grep -q "^$key|" "$S/issuer/personas.txt" || echo "$sub"
  done >> "$S/staff-signin/retired_subjects.txt"
fi
cp "$S/issuer/personas.txt" "$S/staff-signin/personas.txt"
# The authority that signed the notification service's and the issuer's certificates (StaffNoticeSender). Not a secret.
[ ! -f "$S/web/ca.pem" ] || cp "$S/web/ca.pem" "$S/staff-signin/ca.pem"
touch "$S/staff-signin/demo_accounts.txt"
chown -R 10001:10001 "$S/staff-signin"
chmod 600 "$S/staff-signin/service.env" "$S/staff-signin/demo_accounts.txt"

# Database, roles, migrations and grants. Safe to run again; an older stack (runtime role owned everything) is converted in place.
#  - medicuria_signin_owner (no login) owns the database, the schema and every table.
#  - medicuria_signin_runtime (the service's login) owns nothing: it reads and writes rows, cannot drop, alter, truncate or delete,
#    and row security (V003) confines it to the cell the service names on each connection.
export PGPASSWORD=$(cat "$S/db/postgres_password")
P="psql -h postgres -U postgres -v ON_ERROR_STOP=1 -q"
DB=signin_synthetic_test
$P -tAc "SELECT 1 FROM pg_roles WHERE rolname='medicuria_signin_owner'" | grep -q 1   || $P -c "CREATE ROLE medicuria_signin_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS"
$P -tAc "SELECT 1 FROM pg_roles WHERE rolname='medicuria_signin_runtime'" | grep -q 1   || $P -c "CREATE ROLE medicuria_signin_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '$MEDICURIA_SIGNIN_DB_PASSWORD'"
$P -c "ALTER ROLE medicuria_signin_runtime NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS"
$P -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1   || $P -c "CREATE DATABASE $DB OWNER medicuria_signin_owner"
$P -c "ALTER DATABASE $DB OWNER TO medicuria_signin_owner"
D="$P -d $DB"
# Everything the runtime role owned on an older stack passes to the owner role (no effect when it owns nothing).
$D -c "REASSIGN OWNED BY medicuria_signin_runtime TO medicuria_signin_owner"
# Migrations run as the owner role, so new objects are never owned by a login.
$D -c "SET ROLE medicuria_signin_owner" -c "CREATE TABLE IF NOT EXISTS signin_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
for f in /services/staff-signin/db/migration/*.sql; do
  n=$(basename "$f")
  $D -tAc "SELECT 1 FROM signin_migrations WHERE name='$n'" | grep -q 1 && continue
  $D -c "SET ROLE medicuria_signin_owner" -f "$f"
  $D -c "INSERT INTO signin_migrations(name) VALUES ('$n')"
done
$D <<'SQL'
REVOKE ALL ON DATABASE signin_synthetic_test FROM PUBLIC;
GRANT CONNECT ON DATABASE signin_synthetic_test TO medicuria_signin_runtime;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public, medicuria_signin FROM PUBLIC, medicuria_signin_runtime;
REVOKE ALL ON SCHEMA medicuria_signin FROM PUBLIC, medicuria_signin_runtime;
GRANT USAGE ON SCHEMA medicuria_signin TO medicuria_signin_runtime;
GRANT SELECT, INSERT, UPDATE ON medicuria_signin.settings, medicuria_signin.credentials TO medicuria_signin_runtime;
GRANT SELECT, INSERT, UPDATE ON medicuria_signin.recovery_codes TO medicuria_signin_runtime;
GRANT SELECT, INSERT ON medicuria_signin.settings_history, medicuria_signin.audit TO medicuria_signin_runtime;
-- V430 sign-in history and V431 device blocks: append-only, so read and add only.
GRANT SELECT, INSERT ON medicuria_signin.sign_in_events, medicuria_signin.device_block_events TO medicuria_signin_runtime;
-- V435: who issued a one-time password, never its value.
GRANT SELECT, INSERT ON medicuria_signin.one_time_password_issues TO medicuria_signin_runtime;
-- V434: the Settings page. The values are changed in place; proposals and decisions are only ever added.
GRANT SELECT, INSERT, UPDATE ON medicuria_signin.admin_settings TO medicuria_signin_runtime;
GRANT SELECT, INSERT ON medicuria_signin.settings_proposals, medicuria_signin.settings_decisions TO medicuria_signin_runtime;
SQL
# Lock the sign-in of retired job accounts, with an audit line for each. The accounts and their history stay.
if [ -s "$S/staff-signin/retired_subjects.txt" ]; then
  for sub in $(sort -u "$S/staff-signin/retired_subjects.txt" | grep -E '^[0-9a-f-]{36}$'); do
    $D -c "SET ROLE medicuria_signin_owner" -c "SELECT set_config('medicuria.signin_cell','$CELL',false)" -c "WITH l AS (UPDATE medicuria_signin.credentials SET admin_locked=true,updated_at=clock_timestamp()
      WHERE cell_id='$CELL' AND user_ref='$sub' AND NOT admin_locked RETURNING staff_id)
      INSERT INTO medicuria_signin.audit(cell_id,staff_id,kind,reason,occurred_at) SELECT '$CELL',staff_id,'ACCOUNT_LOCKED','the job was retired',clock_timestamp() FROM l" >/dev/null
  done
  rm -f "$S/staff-signin/retired_subjects.txt"
fi
# Staff IDs of the installed accounts start with the letters of the department (staff-id-prefixes.catalog); the number and its check digit stay.
# Only accounts that still carry the installer's own letters change, and only while nothing else refers to the staff ID.
{ echo "SET ROLE medicuria_signin_owner; SELECT set_config('medicuria.signin_cell','$CELL',false);"
  grep -v '^#' "$S/issuer/personas.txt" | cut -d'|' -f1,3 | while IFS='|' read -r key sub; do
    [ "${#sub}" = 36 ] || continue
    letters=$(tr -d '\r' < /init/staff-id-prefixes.catalog | awk -F'|' -v k="$key" 'BEGIN{b=k; sub(/2$/,"",b)} $1==k{a=$2} $1==b{f=$2} END{print a!=""?a:f!=""?f:"STF"}')
    echo "UPDATE medicuria_signin.credentials c SET staff_id='$letters'||substring(staff_id from '-.*'),updated_at=clock_timestamp() WHERE cell_id='$CELL' AND user_ref='$sub' AND staff_id ~ '^(DEMO|NEW)-' AND NOT EXISTS(SELECT 1 FROM medicuria_signin.credentials o WHERE o.cell_id=c.cell_id AND o.staff_id='$letters'||substring(c.staff_id from '-.*')) AND NOT EXISTS(SELECT 1 FROM medicuria_signin.recovery_codes o WHERE o.cell_id=c.cell_id AND o.staff_id=c.staff_id) AND NOT EXISTS(SELECT 1 FROM medicuria_signin.one_time_password_issues o WHERE o.cell_id=c.cell_id AND o.staff_id=c.staff_id);"
  done; } | $D >/dev/null
# Login names of the job accounts (login-names.catalog), when this installation has an address ending. An account that already has a name keeps it, a
# name somebody else holds is left with them, and an account made after this step gets its name on the next run.
DOMAIN=$(printf '%s' "${MEDICURIA_SYNTHETIC_LOGIN_DOMAIN:-}" | tr 'A-Z' 'a-z')
if printf '%s' "$DOMAIN" | grep -Eq '^[a-z0-9-]+(\.[a-z0-9-]+)+$'; then
  { echo "SET ROLE medicuria_signin_owner; SELECT set_config('medicuria.signin_cell','$CELL',false);"
    grep '^job' /init/login-names.catalog | tr -d '\r' | while IFS='|' read -r key name; do
      for n in "" 2; do
        sub=$(grep "^$key$n|" "$S/issuer/personas.txt" | cut -d'|' -f3); [ -n "$sub" ] || continue
        echo "UPDATE medicuria_signin.credentials SET login_name='$name$n@$DOMAIN',updated_at=clock_timestamp() WHERE cell_id='$CELL' AND user_ref='$sub' AND login_name IS NULL AND NOT EXISTS(SELECT 1 FROM medicuria_signin.credentials o WHERE o.cell_id='$CELL' AND o.login_name='$name$n@$DOMAIN');"
      done
    done; } | $D >/dev/null
  echo "login names: $($D -tA -c "SELECT set_config('medicuria.signin_cell','$CELL',false)" -c "SELECT count(*) FROM medicuria_signin.credentials WHERE login_name IS NOT NULL" | tail -1)"
fi
# The backup reader (read only, created by db-init.sh) must still reach this database after the PUBLIC connect right is removed.
$P -tAc "SELECT 1 FROM pg_roles WHERE rolname='medicuria_backup_reader'" | grep -q 1   && $P -c "GRANT CONNECT ON DATABASE $DB TO medicuria_backup_reader"
echo "staff sign-in ready at $PUBLIC"
