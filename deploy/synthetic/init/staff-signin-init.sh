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
# Where the browser reaches the pages (the path of the public address); kept in step with it on every run.
BASE_PATH=$(printf '%s' "$PUBLIC" | sed -E 's#^https://[^/]+##')
sed -i '/MEDICURIA_SIGNIN_BASE_PATH/d' "$S/staff-signin/service.env"
echo "export MEDICURIA_SIGNIN_BASE_PATH='$BASE_PATH'" >> "$S/staff-signin/service.env"
. "$S/staff-signin/service.env"
printf '%s' "$PUBLIC" > "$S/issuer/staff_signin_url"
printf '%s' "http://staff-signin:8095" > "$S/issuer/staff_signin_internal_url"
printf '%s' "${MEDICURIA_SYNTHETIC_DEMO_PERSONAS:-1}" > "$S/issuer/demo_personas"
cp "$S/issuer/personas.txt" "$S/staff-signin/personas.txt"
touch "$S/staff-signin/demo_accounts.txt"
chown -R 10001:10001 "$S/staff-signin"
chmod 600 "$S/staff-signin/service.env" "$S/staff-signin/demo_accounts.txt"

# Database and role, then the migrations (each file once, recorded in a small table).
export PGPASSWORD=$(cat "$S/db/postgres_password")
P="psql -h postgres -U postgres -v ON_ERROR_STOP=1 -q"
$P -tAc "SELECT 1 FROM pg_roles WHERE rolname='medicuria_signin_runtime'" | grep -q 1 \
  || $P -c "CREATE ROLE medicuria_signin_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$MEDICURIA_SIGNIN_DB_PASSWORD'"
$P -tAc "SELECT 1 FROM pg_database WHERE datname='signin_synthetic_test'" | grep -q 1 \
  || $P -c "CREATE DATABASE signin_synthetic_test OWNER medicuria_signin_runtime"
export PGPASSWORD="$MEDICURIA_SIGNIN_DB_PASSWORD"
Q="psql -h postgres -U medicuria_signin_runtime -d signin_synthetic_test -v ON_ERROR_STOP=1 -q"
$Q -c "CREATE TABLE IF NOT EXISTS signin_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
for f in /services/staff-signin/db/migration/*.sql; do
  n=$(basename "$f")
  $Q -tAc "SELECT 1 FROM signin_migrations WHERE name='$n'" | grep -q 1 && continue
  $Q -f "$f"
  $Q -c "INSERT INTO signin_migrations(name) VALUES ('$n')"
done
echo "staff sign-in ready at $PUBLIC"
