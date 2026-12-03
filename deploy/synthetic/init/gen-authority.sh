#!/bin/sh
# One-shot: asks each worker image to print its read-only source grants, into the authority volume that db-init applies after the migrations.
# No secrets are involved. <db>__<key>.sql names the database each file applies to.
set -eu
umask 022
. /init/source-db.sh
case "$1" in
  audit-relay)
    sed -n 's/.*"key": *"\([^"]*\)".*"service": *"\([^"]*\)".*/\1 \2/p' /app/config/sources.json | while read -r key service; do
      database=$(db_for_service "$service") || exit 1
      java -jar /app/app.jar source-authority "$key" > "/authority/${database}__audit-$key.sql"
    done ;;
  analytics-feed)
    sed -n 's/.*"key": *"\([^"]*\)".*"table": *"\([^".]*\)\..*/\1 \2/p' /app/config/feed-sources.json | while read -r key schema; do
      database=$(db_for_schema "$schema") || exit 1
      java -jar /app/app.jar source-authority "$key" > "/authority/${database}__feed-$key.sql"
    done ;;
  m13-feed)
    java -jar /app/app.jar feed-relay source-authority > /authority/clinical_synthetic_test__m13-feed.sql ;;
  *) echo "unknown authority source $1" >&2; exit 1 ;;
esac
