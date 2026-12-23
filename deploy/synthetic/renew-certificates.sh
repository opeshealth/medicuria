#!/usr/bin/env bash
# Shows when the certificates of this server's stack end, and renews them. When they end, nobody can sign in.
#   bash deploy/synthetic/renew-certificates.sh            shows the end dates; changes nothing
#   bash deploy/synthetic/renew-certificates.sh --apply    makes new ones (825 days, or MEDICURIA_SYNTHETIC_CERT_DAYS)
# Take a backup first (backup-nightly.sh). The running services keep the old certificates until they restart, so choose a quiet hour: after
# --apply the script prints the restart command. The work itself is init/renew-tls.sh, in a helper container without network.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
. "$HERE/hospital-settings.sh"
medicuria_load_settings
PROJECT="${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}"
case "${1:-}" in '') MODE=check ;; --apply) MODE=apply ;; *) echo "unknown option $1 (use --apply or nothing)" >&2; exit 2 ;; esac
id="$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=clinical-core" | head -n 1)"
[ -n "$id" ] || { echo "clinical-core of $PROJECT is not running on this machine" >&2; exit 1; }
image="$(docker inspect -f '{{.Image}}' "$id")"
RO=":ro"; [ "$MODE" = apply ] && RO=""
MSYS_NO_PATHCONV=1 docker run --rm --network none --user 0:0 -e "MEDICURIA_SYNTHETIC_CERT_DAYS=${MEDICURIA_SYNTHETIC_CERT_DAYS:-825}" \
  -v "${PROJECT}_secrets:/secrets$RO" -v "$HERE/init:/init:ro" --entrypoint sh "$image" /init/renew-tls.sh "$MODE"
public="$(medicuria_public_certificate_end)"
[ -z "$public" ] || echo "address staff open:    $public (when a proxy holds its own certificate, renew that one in the proxy, not here)"
if [ "$MODE" = apply ]; then
  echo "Now restart the whole stack once (a few minutes without service) and check sign-in:"
  echo "  docker restart \$(docker ps -q --filter label=com.docker.compose.project=$PROJECT)"
  echo "Devices that open this server's own address directly must trust the new authority: hand out web/ca.pem of the secrets volume again."
fi
