{{- $password := index . "truststore-password" -}}
{{- if or (not $password) (contains "\x00" $password) -}}{{ fail "invalid JVM truststore password" }}{{- end -}}
"-Djavax.net.ssl.trustStorePassword={{ $password | replace "\\" "\\\\" | replace "\"" "\\\"" | replace "\n" "\\n" | replace "\r" "\\r" | replace "\t" "\\t" | replace "\f" "\\f" }}"
