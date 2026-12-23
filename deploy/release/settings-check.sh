#!/bin/sh
# Are the settings there with which a service asks whether something is paid? Run by deploy.sh in the secrets-init container, read from stdin; it reads
# only, and names what is missing, never a value. Without them unpaid patients are treated and nobody is told.
#   sh -s before     what the installation must already have
#   sh -s after      what init/round3-links.sh adds during the release
# Run by deploy.sh itself, with the rendered compose files on stdin instead:
#   sh settings-check.sh links   the addresses the compose files must give
set -eu
S=${MEDICURIA_SECRETS_DIR:-/secrets}; bad=0
miss() { echo "  missing: $*" >&2; bad=1; }
names() { # <file> <prefix> <names...>
  f=$1; p=$2; shift 2
  for n in "$@"; do grep -qE "(^|[[:space:]])$p$n=['\"]?[^'\"[:space:]]" "$S/$f" 2>/dev/null || miss "$p$n in $f"; done
}
case "${1:-}" in
  before)
    names clinical-core/service.env MEDICURIA_M03_CLEARANCE_ ORIGIN ISSUER AUDIENCE SERVICE_ACTOR_ID TOKEN_ENDPOINT CLIENT_ID CLIENT_SECRET_FILE CELL_ID TENANT_ID
    [ -s "$S/clinical-core/m03_clearance_client_secret" ] || miss "clinical-core/m03_clearance_client_secret"
    grep -q '^medicuria-synthetic-m03-clearance|' "$S/issuer/service_clients" 2>/dev/null || miss "the client medicuria-synthetic-m03-clearance in issuer/service_clients"
    names operations-core/service.env MEDICURIA_M19_CAPTURE_ CELL TENANT FACILITY FROM DB_PASSWORD
    [ "$bad" = 0 ] || echo "  (MEDICURIA_M19_CAPTURE_*: deploy/synthetic/enable-charge-capture.sh)" >&2 ;;
  after)
    names pharmacy-core/service.env MEDICURIA_M13_M19_ BASE_URL AUDIENCE
    grep '^medicuria-synthetic-m13-release|' "$S/issuer/exchange_clients" 2>/dev/null | grep -q medicuria-synthetic-operations ||
      miss "medicuria-synthetic-operations for medicuria-synthetic-m13-release in issuer/exchange_clients (first deploy/synthetic/enable-m13-release.sh)"
    # Without these the switch "a clinic session waits until the patient has paid" would hold nobody.
    names specialty-core/service.env MEDICURIA_SPECIALTY_BILLING_ SERVICE_ACTOR_ID SCOPES
    [ -s "$S/specialty-core/billing_client_secret" ] || miss "specialty-core/billing_client_secret"
    grep '^medicuria-synthetic-m17-sessions|' "$S/issuer/service_clients" 2>/dev/null | grep -q '|m19:session_capture|' ||
      miss "the client medicuria-synthetic-m17-sessions in issuer/service_clients" ;;
  links)
    # Without both, every insurer share typed on a bill is only marked "not checked" and a wrong one goes to the insurer (billing/AgreedShare).
    rendered=$(cat)
    link() { printf '%s\n' "$rendered" | grep -qE "^[[:space:]]+$1: ['\"]?$2" || miss "$1 ($3)"; }
    link MEDICURIA_OPERATIONS_INSURANCE_BASE_URL 'https://[^[:space:]]' "operations-core, deploy/synthetic/compose.e2e.yaml"
    link MEDICURIA_INSURANCE_OIDC_AUDIENCE "[^[:space:]'\"]" "web, deploy/synthetic/compose.e2e.yaml"
    [ "$bad" = 0 ] || exit 1
    echo "links between services in the compose files: all there"; exit 0 ;;
  *) echo "usage: settings-check.sh before|after|links" >&2; exit 2 ;;
esac
[ "$bad" = 0 ] || exit 1
echo "payment settings $1 the release: all there"
