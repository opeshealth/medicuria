#!/usr/bin/env sh
# Makes the credentials of one local PACS. Usage: init-secrets.sh <new directory> <facility uuid>. It never overwrites and prints no secret.
set -eu
out=${1:?new directory}; facility=${2:?facility uuid}
echo "$facility" | grep -Eq '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' || { echo "facility must be a lower-case UUID" >&2; exit 2; }
[ ! -e "$out" ] || { echo "$out already exists; remove it yourself to make new credentials" >&2; exit 2; }
umask 077
mkdir -p "$out/gateway" "$out/orthanc" "$out/clinical-core"
password=$(openssl rand -hex 32); qido=$(openssl rand -hex 32); worklist=$(openssl rand -hex 32)
printf '{"RegisteredUsers": {"gateway": "%s"}}\n' "$password" > "$out/orthanc/users.json"
printf 'gateway:%s' "$password" | openssl base64 -A > "$out/gateway/orthanc-basic"
printf '%s' "$qido" > "$out/gateway/qido-token"
printf '%s' "$worklist" > "$out/gateway/worklist-token"
printf '%s' "$qido" > "$out/clinical-core/$facility.token"
printf '%s' "$worklist" > "$out/clinical-core/$facility.worklist-token"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$out/clinical-core/$facility.pem" 2>/dev/null
echo "Credentials written to $out. Mount $out/clinical-core as MEDICURIA_M12_PACS_CREDENTIAL_DIR and MEDICURIA_M12_WORKLIST_CREDENTIAL_DIR of clinical-core."
