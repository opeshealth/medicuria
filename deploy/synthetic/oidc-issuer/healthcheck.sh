#!/usr/bin/env bash
# Healthy only if discovery answers over TLS verified against the stack's throw-away CA and names the configured issuer.
set -euo pipefail
dir=/run/medicuria
issuer=$(cat "$dir/issuer_url")
# The issuer's own certificate name (secrets.sh), not the issuer address: that may be served elsewhere, such as https://<web host>/oidc.
host=oidc-synthetic.test
ca=$(openssl pkcs12 -in "$dir/tls.p12" -passin "file:$dir/tls.pass" -cacerts -nokeys 2>/dev/null)
printf 'GET /.well-known/openid-configuration HTTP/1.1\r\nHost: %s\r\nConnection: close\r\n\r\n' "$host" |
  timeout 4 openssl s_client -quiet -connect "$host:443" -servername "$host" -verify_hostname "$host" -verify_return_error -CAfile <(printf '%s\n' "$ca") 2>/dev/null |
  grep -qF "\"issuer\":\"$issuer\""
