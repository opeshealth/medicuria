#!/usr/bin/env bash
# Runs the real Caddyfile against stub services. It proves the gateway rules only: Orthanc and OHIF are not started.
set -euo pipefail
export MSYS_NO_PATHCONV=1
here=$(cd "$(dirname "$0")" && pwd); image=${CADDY_IMAGE:-caddy:2.10.2-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d}
p=medicuria-pacs-gwtest; work=$(mktemp -d)
host(){ command -v cygpath >/dev/null && cygpath -m "$1" || echo "$1"; }
clean(){ docker rm -f $p-gw $p-stub >/dev/null 2>&1 || true; docker network rm $p >/dev/null 2>&1 || true; rm -rf "$work"; }
trap clean EXIT
sh "$here/init-secrets.sh" "$work/s" 00000000-0000-4000-8000-000000000001 >/dev/null
mkdir "$work/tls"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=test" -addext "subjectAltName=DNS:viewer.test,DNS:api.test" -keyout "$(host "$work/tls/tls.key")" -out "$(host "$work/tls/tls.crt")" 2>/dev/null
cat > "$work/stub" <<'C'
{
	admin off
	auto_https off
}
:8480 {
	@ok {
		path /api/v1/imaging/viewer-gate/check
		header Cookie "__Host-medicuria-viewer=good"
		header X-Forwarded-Method GET
		header X-Forwarded-Uri /*
	}
	respond @ok 200
	@redeem path /api/v1/imaging/viewer-gate/redeem
	redir @redeem /viewer?{query} 303
	respond 403
}
:8042 {
	@basic header Authorization "Basic {$BASIC}"
	respond @basic "ORTHANC {method} {path} cookie[{header.Cookie}]"
	respond 401
}
:80 {
	respond "OHIF cookie[{header.Cookie}]"
}
C
docker network create $p >/dev/null
docker run -d --name $p-stub --network $p --network-alias orthanc --network-alias ohif --network-alias clinical -e BASIC="$(cat "$work/s/gateway/orthanc-basic")" -v "$(host "$work/stub"):/etc/caddy/Caddyfile:ro" "$image" >/dev/null
docker run -d --name $p-gw --network $p --network-alias viewer.test --network-alias api.test -e PACS_VIEWER_HOST=viewer.test -e PACS_API_HOST=api.test -e PACS_CLINICAL_ORIGIN=http://clinical:8480 \
 -v "$(host "$here/Caddyfile"):/etc/caddy/Caddyfile:ro" -v "$(host "$work/tls"):/run/tls:ro" -v "$(host "$work/s/gateway"):/run/pacs:ro" -p 127.0.0.1::8443 -p 127.0.0.1::9443 "$image" >/dev/null
port(){ docker port $p-gw "$1" | head -1 | sed 's/.*://'; }
v=$(port 8443); a=$(port 9443); n=0
ask(){ curl -sk --path-as-is --resolve "viewer.test:$v:127.0.0.1" --resolve "api.test:$a:127.0.0.1" -w ' %{http_code}' "$@"; }
is(){ n=$((n+1)); case "$2" in *"$3"*) ;; *) echo "FAIL $1: got [$2], expected [$3]"; docker logs $p-gw 2>&1 | tail -5; exit 1;; esac; }
for i in $(seq 1 30); do ask "https://viewer.test:$v/" >/dev/null 2>&1 && break; sleep 1; done
good="Cookie: __Host-medicuria-viewer=good"; q=$(cat "$work/s/gateway/qido-token"); w=$(cat "$work/s/gateway/worklist-token"); id=00000000-0000-4000-8000-000000000002
is "viewer without a session" "$(ask "https://viewer.test:$v/viewer")" " 403"
is "archive without a session" "$(ask "https://viewer.test:$v/dicom-web/studies/1.2")" " 403"
is "launch goes to the gate" "$(ask -D - "https://viewer.test:$v/IHEInvokeImageDisplay?studyUID=1.2")" "303"
is "launch is GET only" "$(ask -X POST "https://viewer.test:$v/IHEInvokeImageDisplay")" " 405"
is "viewer with a session" "$(ask -H "$good" "https://viewer.test:$v/viewer")" "OHIF cookie[] 200"
is "archive with a session, cookie kept back" "$(ask -H "$good" "https://viewer.test:$v/dicom-web/studies/1.2")" "ORTHANC GET /dicom-web/studies/1.2 cookie[] 200"
is "write with a session" "$(ask -X POST -H "$good" "https://viewer.test:$v/dicom-web/studies/1.2")" " 403"
is "Orthanc administration is not routed" "$(ask -H "$good" "https://viewer.test:$v/system")" "OHIF"
is "study search" "$(ask -H "Authorization: Bearer $q" "https://api.test:$a/dicom-web/studies?StudyInstanceUID=1.2")" "ORTHANC GET /dicom-web/studies"
is "worklist entry" "$(ask -X PUT -d '{}' -H "Authorization: Bearer $w" "https://api.test:$a/worklists/$id")" "ORTHANC PUT /worklists/$id"
is "worklist with the search credential" "$(ask -X PUT -d '{}' -H "Authorization: Bearer $q" "https://api.test:$a/worklists/$id")" " 403"
is "search with the worklist credential" "$(ask -H "Authorization: Bearer $w" "https://api.test:$a/dicom-web/studies")" " 403"
is "no credential" "$(ask "https://api.test:$a/dicom-web/studies")" " 403"
is "empty credential" "$(ask -H "Authorization: Bearer " "https://api.test:$a/dicom-web/studies")" " 403"
is "instances are not served to the search credential" "$(ask -H "Authorization: Bearer $q" "https://api.test:$a/dicom-web/studies/1.2/series")" " 403"
docker stop $p-stub >/dev/null
is "clinical-core away: closed" "$(ask -m 20 -H "$good" "https://viewer.test:$v/viewer")" " 503"
docker logs $p-gw 2>&1 | grep -E "studyUID|$q|$w" && { echo "FAIL request data in the log"; exit 1; }
echo "PACS gateway: $n checks passed"
