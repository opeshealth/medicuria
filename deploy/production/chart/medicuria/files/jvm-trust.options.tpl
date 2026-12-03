{{- if not (index . "truststore.p12") -}}{{ fail "empty JVM truststore" }}{{- end -}}
{{- if not (index . "db-ca.pem" | default "" | trim) -}}{{ fail "empty database CA" }}{{- end -}}
{{- $password := index . "truststore-password" -}}
{{- if or (not $password) (contains "\x00" $password) -}}{{ fail "invalid JVM truststore password" }}{{- end -}}
"-Djavax.net.ssl.trustStorePassword={{ $password | replace "\\" "\\\\" | replace "\"" "\\\"" | replace "\n" "\\n" | replace "\r" "\\r" | replace "\t" "\\t" | replace "\f" "\\f" }}"
