#!/usr/bin/env bash
# Prepare the real M24 roster service for the clinical PostgreSQL integration suite.
set -euo pipefail
container=${1:?expected a running disposable clinical CI PostgreSQL container}
cd "$(dirname "$0")/.."
docker exec "$container" psql -X -U postgres -d cc_ci -v ON_ERROR_STOP=1 -q -c \
  "CREATE ROLE medicuria_hr_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD 'cc-ci-only'"
for migration in services/hr-payroll-core/db/migration/V*.sql; do
  docker exec -i "$container" psql -X -U postgres -d cc_ci -v ON_ERROR_STOP=1 -q < "$migration"
done
mvn -B -ntp -f services/hr-payroll-core/pom.xml -DskipTests package
