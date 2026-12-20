#!/usr/bin/env bash
# Prepare the real M24 roster and M02 scheduling services for the clinical PostgreSQL integration suite.
set -euo pipefail
container=${1:?expected a running disposable clinical CI PostgreSQL container}
cd "$(dirname "$0")/.."
docker exec "$container" psql -X -U postgres -d cc_ci -v ON_ERROR_STOP=1 -q -c \
  "CREATE ROLE medicuria_hr_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD 'cc-ci-only'"
for migration in $(printf '%s\n' services/hr-payroll-core/db/migration/V*.sql | sort -V); do
  docker exec -i "$container" psql -X -U postgres -d cc_ci -v ON_ERROR_STOP=1 -q < "$migration"
done
mvn -B -ntp -f services/hr-payroll-core/pom.xml -DskipTests package
# M12 imaging links native M02 appointments. The test gives this role a password of its own for one run.
docker exec "$container" psql -X -U postgres -d cc_ci -v ON_ERROR_STOP=1 -q -c \
  "CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS"
for migration in $(printf '%s\n' services/scheduling-core/db/migration/V*.sql | sort -V); do
  docker exec -i "$container" psql -X -U postgres -d cc_ci -v ON_ERROR_STOP=1 -q < "$migration"
done
mvn -B -ntp -f services/scheduling-core/pom.xml -DskipTests package
