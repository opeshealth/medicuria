{{/*
Facts about each workload that an operator must not change: port, env prefix, database, and the role names the migrations grant to.
gates: Issue #71 modules this service enforces. zone: reads MEDICURIA_<prefix>_FACILITY_ZONE.
*/}}
{{- define "medicuria.registry" -}}
analytics-core: {prefix: ANALYTICS, port: 8098, db: analytics, role: medicuria_analytics_runtime, zone: true}
audit-core: {prefix: AUDIT, port: 8097, db: audit, role: medicuria_audit_runtime}
cell-lifecycle-core: {prefix: FLEET, port: 8100, db: fleet, role: medicuria_fleet_runtime, zone: true, secrets: {MEDICURIA_FLEET_ROUTING_KEY: routing-key}}
clinical-content-core: {prefix: CONTENT, port: 8096, db: content, role: medicuria_content_runtime, zone: true}
hr-payroll-core: {prefix: HR, port: 8103, db: hr, role: medicuria_hr_runtime, zone: true, governed: {MEDICURIA_HR_MIN_REST_HOURS: minRestHours}}
insurance-core: {prefix: INSURANCE, port: 8120, db: insurance, role: medicuria_insurance_runtime, gates: [M20]}
integration-management-core: {prefix: INTEGRATION_MANAGEMENT, port: 8135, db: integration, role: medicuria_integration_runtime}
nutrition-core: {prefix: NUTRITION, port: 8095, db: nutrition, role: medicuria_nutrition_runtime, zone: true, governed: {MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS: allergyMaxAgeHours, MEDICURIA_NUTRITION_MEAL_WINDOW_MINUTES: mealWindowMinutes}}
offline-sync-core: {prefix: OFFLINE, port: 8099, db: offline, role: medicuria_offline_runtime, zone: true}
operations-core: {prefix: OPS, port: 8094, db: operations, role: medicuria_operations_runtime, gates: [M14, M15, M19, M36]}
pharmacy-core: {prefix: PHARMACY, port: 8096, db: pharmacy, role: medicuria_pharmacy_runtime, zone: true, gates: [M13]}
portal-core: {prefix: PORTAL, port: 8118, db: portal, role: medicuria_portal_runtime, gates: [M18]}
privacy-core: {prefix: PRIVACY, port: 8132, db: privacy, role: medicuria_privacy_runtime}
referrals-core: {prefix: REFERRAL, port: 8116, db: referrals, role: medicuria_referral_runtime}
reliability-core: {prefix: RELIABILITY, port: 8101, db: reliability, role: medicuria_reliability_runtime, zone: true}
scheduling-core: {prefix: SCHEDULING, port: 8102, db: scheduling, role: medicuria_schedule_runtime}
specialty-core: {prefix: SPECIALTY, port: 8117, db: specialty, role: medicuria_specialty_runtime, gates: [M17]}
{{- end -}}

{{- define "medicuria.workerRegistry" -}}
analytics-feed: {db: analytics_feed, role: medicuria_analytics_feed_runtime, configEnv: MEDICURIA_ANALYTICS_FEED_CONFIG, sourcesEnv: MEDICURIA_ANALYTICS_FEED_SOURCES}
audit-relay: {db: audit_relay, role: medicuria_audit_relay_runtime, configEnv: MEDICURIA_AUDIT_RELAY_CONFIG, sourcesEnv: MEDICURIA_AUDIT_RELAY_SOURCES}
{{- end -}}

{{- define "medicuria.clinicalGates" -}}[M07, M08, M09, M10, M11, M12]{{- end -}}
{{- define "medicuria.helperRoles" -}}medicuria_lookup_indexer medicuria_outbox_dispatcher medicuria_nutrition_dispatcher medicuria_schedule_dispatcher medicuria_operations_evidence_issuer{{- end -}}

{{- define "medicuria.name" -}}{{ .Release.Name }}{{- end -}}

{{- define "medicuria.labels" -}}
app.kubernetes.io/part-of: medicuria
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
{{- end -}}

{{- define "medicuria.selector" -}}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/name: {{ .name }}
{{- end -}}

{{/* Digest-pinned image reference; a tag or an empty digest refuses to render. Args: name, image. */}}
{{- define "medicuria.image" -}}
{{- $repo := required (printf "image.repository is required for %s" .name) .image.repository -}}
{{- $digest := required (printf "image.digest is required for %s" .name) .image.digest -}}
{{- if not (regexMatch "^sha256:[0-9a-f]{64}$" $digest) -}}{{- fail (printf "image.digest for %s must be a sha256 digest" .name) -}}{{- end -}}
{{- printf "%s@%s" $repo $digest -}}
{{- end -}}

{{- define "medicuria.podSecurity" -}}
runAsNonRoot: true
runAsUser: {{ . }}
runAsGroup: {{ . }}
fsGroup: {{ . }}
seccompProfile:
  type: RuntimeDefault
{{- end -}}

{{- define "medicuria.containerSecurity" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities:
  drop: ["ALL"]
{{- end -}}

{{/* One ExternalSecret. Args: root, name, annotations (optional), type (optional), items: list of {key, remote, binary}. */}}
{{- define "medicuria.externalSecret" -}}
{{- $s := .root.Values.secretStore -}}
apiVersion: external-secrets.io/v1
kind: ExternalSecret
metadata:
  name: {{ .name }}
  labels:
    app.kubernetes.io/part-of: medicuria
    app.kubernetes.io/instance: {{ .root.Release.Name }}
  {{- with .annotations }}
  annotations:
    {{- toYaml . | nindent 4 }}
  {{- end }}
spec:
  refreshInterval: {{ default $s.refreshInterval .refreshInterval | quote }}
  secretStoreRef:
    kind: {{ $s.kind }}
    name: {{ required "secretStore.name is required" $s.name }}
  target:
    name: {{ .name }}
    creationPolicy: Owner
    {{- with .deletionPolicy }}
    deletionPolicy: {{ . }}
    {{- end }}
    {{- with .type }}
    template:
      type: {{ . }}
    {{- end }}
    {{- if .javaTrust }}
    template:
      engineVersion: v2
      mergePolicy: Merge
      data:
        jvm-trust.options: |-
          {{- .root.Files.Get "files/jvm-trust.options.tpl" | nindent 10 }}
    {{- end }}
  data:
    {{- range .items }}
    - secretKey: {{ .key }}
      remoteRef:
        key: {{ required "secretStore.pathPrefix is required" $s.pathPrefix }}/{{ .remote }}
        {{- if .binary }}
        decodingStrategy: Base64
        {{- end }}
    {{- end }}
{{- end -}}

{{/* JDBC URL with verified TLS. Args: root, db. */}}
{{- define "medicuria.jdbc" -}}
{{- $d := .root.Values.database -}}
jdbc:postgresql://{{ required "database.host is required" $d.host }}:{{ $d.port }}/medicuria_{{ .db }}?sslmode=verify-full&sslrootcert=/run/medicuria/trust/db-ca.pem
{{- end -}}

{{- define "medicuria.jvmBase" -}}
-XX:+UseContainerSupport -XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError -Djava.io.tmpdir=/tmp -Djavax.net.ssl.trustStore=/run/medicuria/trust/truststore.p12 -Djavax.net.ssl.trustStoreType=PKCS12
{{- end -}}

{{- define "medicuria.javaOpts" -}}
{{ include "medicuria.jvmBase" . }} -Djavax.net.ssl.trustStorePassword=$(MEDICURIA_TRUSTSTORE_PASSWORD)
{{- end -}}

{{/* Explicit keys prevent a partial Secret from mounting an absent store and triggering JSSE's default-CA fallback. */}}
{{- define "medicuria.jvmTrustVolume" -}}
secretName: {{ include "medicuria.name" .root }}-trust
optional: false
items:
  - {key: truststore.p12, path: truststore.p12}
  - {key: db-ca.pem, path: db-ca.pem}
  - {key: truststore-password, path: truststore-password}
  {{- if .optionsFile }}
  - {key: jvm-trust.options, path: jvm-trust.options}
  {{- end }}
{{- end -}}

{{/* Legacy image entrypoints split JAVA_OPTS. Only fixed arguments cross that boundary. */}}
{{- define "medicuria.javaFileOpts" -}}
{{ include "medicuria.jvmBase" . }} @/run/medicuria/trust/jvm-trust.options
{{- end -}}

{{- define "medicuria.gateEnv" -}}
{{- $root := .root -}}
{{- range $m := .gates }}
{{- $g := index $root.Values.gatedModules $m }}
{{- if $g.enabled }}
{{- if not (regexMatch "^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,255}$" (default "" $g.authorizationRef)) }}{{ fail (printf "gatedModules.%s.authorizationRef must be a written authorization reference" $m) }}{{ end }}
- name: MEDICURIA_{{ $m }}_ENABLED
  value: "true"
- name: MEDICURIA_{{ $m }}_AUTHORIZATION_REF
  value: {{ $g.authorizationRef | quote }}
{{- end }}
{{- end }}
{{- end -}}

{{/* Default-deny baseline plus DNS for a workload's egress rules. */}}
{{- define "medicuria.dnsEgress" -}}
- to:
    - namespaceSelector:
        matchLabels:
          {{- toYaml .Values.network.dnsNamespaceLabels | nindent 10 }}
      podSelector:
        matchLabels:
          {{- toYaml .Values.network.dnsPodLabels | nindent 10 }}
  ports:
    - {protocol: UDP, port: 53}
    - {protocol: TCP, port: 53}
{{- end -}}

{{- define "medicuria.cidrEgress" -}}
{{- $port := .port -}}
{{- range .cidrs }}
- to:
    - ipBlock:
        cidr: {{ . }}
  ports:
    - {protocol: TCP, port: {{ $port }}}
{{- end }}
{{- end -}}

{{- define "medicuria.edgePeer" -}}
- namespaceSelector:
    matchLabels:
      {{- toYaml .Values.edge.namespaceLabels | nindent 6 }}
  podSelector:
    matchLabels:
      {{- toYaml .Values.edge.podLabels | nindent 6 }}
{{- end -}}
