{{/*
Optional connections of the Spring services that the code reads from its environment. Each is off by default and refuses to render when incomplete,
because the service would otherwise start half-configured (the M20 relay stops start-up; the others would only log and refuse the work).
services.yaml includes these by service name, so a service without a connection gets nothing.

  evidenceIssuers.<referrals|privacy|operations>: the two-person evidence issuer login (R001) and its Ed25519 signing key.
  m37Provider: operations-core hands M37 messages to the delivery provider; bearer and callback keys come from the secret store.
  m37Roster: operations-core reads who is on duty from the M02 roster, one facility service token per facility.
  claimProgrammesRelay: M20 submitted claims to programmes-core (FIN), with its own client credentials.
  insuranceBillingLedger: M20 reads charges and posts settlements on the M19 ledger in operations-core.
  services.programmes-core.ownerReads: programmes-core checks that a referenced record exists in its owning module.
*/}}

{{/* Fixed facts of each evidence issuer. */}}
{{- define "medicuria.evidenceIssuerRegistry" -}}
referrals: {service: referrals-core, prefix: REFERRAL, module: M16, db: referrals, role: medicuria_referral_evidence_issuer}
privacy: {service: privacy-core, prefix: PRIVACY, module: M32, db: privacy, role: medicuria_privacy_evidence_issuer}
operations: {service: operations-core, prefix: OPS, module: M27, db: operations, role: medicuria_operations_evidence_issuer}
{{- end -}}

{{/* Enabled evidence issuers as a YAML map, checked. Args: root. */}}
{{- define "medicuria.evidenceIssuers" -}}
{{- $root := . -}}
{{- $reg := include "medicuria.evidenceIssuerRegistry" . | fromYaml -}}
{{- $out := dict -}}
{{- range $key := keys $reg | sortAlpha -}}
{{- $f := index $reg $key -}}
{{- $s := index $root.Values.evidenceIssuers $key -}}
{{- if $s.enabled -}}
{{- if not (index $root.Values.services $f.service).enabled }}{{ fail (printf "evidenceIssuers.%s requires %s to be enabled" $key $f.service) }}{{ end -}}
{{- if not (regexMatch "^[A-Za-z0-9_-]{1,40}$" (default "" $s.signingKeyId)) }}{{ fail (printf "evidenceIssuers.%s.signingKeyId is required (1 to 40 of A-Z a-z 0-9 _ -)" $key) }}{{ end -}}
{{- $_ := set $out $key (merge (dict "signingKeyId" $s.signingKeyId) $f) -}}
{{- end -}}
{{- end -}}
{{- toYaml $out -}}
{{- end -}}

{{/* Owner modules that programmes-core can read, with the service that answers for each. Only enabled services. Args: root. */}}
{{- define "medicuria.programmesOwners" -}}
{{- $v := .Values -}}
{{- $out := dict -}}
{{- if $v.clinicalCore.enabled }}{{ range (list "M04" "M09" "M11") }}{{ $_ := set $out . $v.clinicalCore.host }}{{ end }}{{ end -}}
{{- range $pair := list (list "M13" "pharmacy-core") (list "M16" "referrals-core") (list "M17" "specialty-core") (list "M19" "operations-core") (list "M20" "insurance-core") -}}
{{- $s := index $v.services (index $pair 1) -}}
{{- if $s.enabled }}{{ $_ := set $out (index $pair 0) $s.host }}{{ end -}}
{{- end -}}
{{- toYaml $out -}}
{{- end -}}

{{/* Validates the connections of one service and returns nothing. Args: root, name. */}}
{{- define "medicuria.connectionsCheck" -}}
{{- $v := .root.Values -}}
{{- $host := "^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$" -}}
{{- if and (eq .name "operations-core") $v.m37Roster.enabled -}}
{{- $m02 := index $v.services "scheduling-core" -}}
{{- if not (and $m02.enabled (regexMatch $host $m02.host)) }}{{ fail "m37Roster requires scheduling-core to be enabled with its ingress DNS hostname" }}{{ end -}}
{{- if not $v.m37Roster.facilityIds }}{{ fail "m37Roster requires facilityIds" }}{{ end -}}
{{- end -}}
{{- if eq .name "operations-core" -}}
{{- $n := $v.m37Provider -}}
{{- if and $n.callbacks.enabled (not $n.enabled) }}{{ fail "m37Provider.callbacks requires m37Provider.enabled" }}{{ end -}}
{{- if $n.enabled -}}
{{- if not (regexMatch "^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$" (default "" $n.name)) }}{{ fail "m37Provider.name is required" }}{{ end -}}
{{- if not (hasPrefix "https://" (default "" $n.url)) }}{{ fail "m37Provider.url must be an https address" }}{{ end -}}
{{- $target := (urlParse $n.url).hostname | lower -}}
{{- if not (regexMatch $host $target) }}{{ fail "m37Provider.url must name a DNS host" }}{{ end -}}
{{- if not (has $target $n.allowedHosts) }}{{ fail "m37Provider.allowedHosts must contain the host of m37Provider.url" }}{{ end -}}
{{- if not $n.cidrs }}{{ fail "m37Provider.cidrs is required: the network policy allows no other way out" }}{{ end -}}
{{- end -}}
{{- end -}}
{{- if eq .name "insurance-core" -}}
{{- $r := $v.claimProgrammesRelay -}}
{{- if $r.enabled -}}
{{- $p := index $v.services "programmes-core" -}}
{{- if not (and $p.enabled (regexMatch $host $p.host) $p.oidcAudience) }}{{ fail "claimProgrammesRelay requires programmes-core to be enabled with its host and oidcAudience" }}{{ end -}}
{{- if not (regexMatch "^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$" $r.clientId) }}{{ fail "claimProgrammesRelay.clientId is required" }}{{ end -}}
{{- if not $r.serviceActorId }}{{ fail "claimProgrammesRelay.serviceActorId is required" }}{{ end -}}
{{- if not $r.facilityIds }}{{ fail "claimProgrammesRelay.facilityIds is required" }}{{ end -}}
{{- if not $v.cell.id }}{{ fail "claimProgrammesRelay requires cell.id" }}{{ end -}}
{{- range (list "backoffSeconds" "maxBackoffSeconds" "leaseSeconds" "intervalSeconds" "timeoutSeconds") }}{{ if not (index $r .) }}{{ fail (printf "claimProgrammesRelay.%s is required; it has no default" .) }}{{ end }}{{ end -}}
{{- if lt (int $r.maxBackoffSeconds) (int $r.backoffSeconds) }}{{ fail "claimProgrammesRelay.maxBackoffSeconds must be at least backoffSeconds" }}{{ end -}}
{{- end -}}
{{- $l := $v.insuranceBillingLedger -}}
{{- if $l.enabled -}}
{{- $o := index $v.services "operations-core" -}}
{{- if not (and $o.enabled (regexMatch $host $o.host) $o.oidcAudience) }}{{ fail "insuranceBillingLedger requires operations-core to be enabled with its host and oidcAudience" }}{{ end -}}
{{- end -}}
{{- end -}}
{{- if and (eq .name "programmes-core") (index $v.services "programmes-core").ownerReads.enabled -}}
{{- if not (index $v.services "programmes-core").ownerReads.facilityIds }}{{ fail "services.programmes-core.ownerReads requires facilityIds" }}{{ end -}}
{{- end -}}
{{- end -}}

{{/* Items added to the service's own ExternalSecret. Args: root, name. */}}
{{- define "medicuria.connectionSecretItems" -}}
{{- $root := .root -}}
{{- $items := list -}}
{{- range $key, $e := include "medicuria.evidenceIssuers" $root | fromYaml -}}
{{- if eq $e.service $.name -}}
{{- $items = append $items (dict "key" "evidence-issuer-db-password" "remote" (printf "%s/evidence-issuer-db-password" $e.service)) -}}
{{- $items = append $items (dict "key" "evidence-signing-key" "remote" (printf "%s/evidence-signing-key" $e.service)) -}}
{{- end -}}
{{- end -}}
{{- if and (eq .name "operations-core") $root.Values.m37Provider.enabled -}}
{{- $items = append $items (dict "key" "m37-provider-bearer" "remote" "operations-core/m37-provider/bearer") -}}
{{- if $root.Values.m37Provider.callbacks.enabled -}}
{{- $items = append $items (dict "key" "m37-provider-callback-keys" "remote" "operations-core/m37-provider/callback-keys") -}}
{{- end -}}
{{- end -}}
{{- if and (eq .name "insurance-core") $root.Values.claimProgrammesRelay.enabled -}}
{{- $items = append $items (dict "key" "m20-programmes-client-secret" "remote" "insurance-core/m20-programmes/client-secret") -}}
{{- end -}}
{{- if and (eq .name "insurance-core") $root.Values.insuranceBillingLedger.enabled $root.Values.insuranceBillingLedger.clientId -}}
{{- $items = append $items (dict "key" "m20-ledger-client-secret" "remote" "insurance-core/m20-ledger/client-secret") -}}
{{- end -}}
{{- toYaml $items -}}
{{- end -}}

{{/* Extra ExternalSecrets: short-lived facility tokens. Args: root, name. */}}
{{- define "medicuria.connectionSecrets" -}}
{{- $root := .root -}}
{{- $prefix := include "medicuria.name" $root -}}
{{- if and (eq .name "operations-core") $root.Values.m37Roster.enabled }}
{{- range $facility := $root.Values.m37Roster.facilityIds }}
---
{{ include "medicuria.externalSecret" (dict "root" $root "name" (printf "%s-m37-roster-%s" $prefix $facility) "refreshInterval" (printf "%ds" (int $root.Values.m37Roster.refreshSeconds)) "deletionPolicy" "Delete" "items" (list (dict "key" "token" "remote" (printf "operations-core/m37-roster/%s/token" $facility)))) }}
{{- end }}
{{- end }}
{{- $p := index $root.Values.services "programmes-core" }}
{{- if and (eq .name "programmes-core") $p.ownerReads.enabled }}
{{- $owners := include "medicuria.programmesOwners" $root | fromYaml }}
{{- range $facility := $p.ownerReads.facilityIds }}
{{- $items := list }}
{{- range $m := keys $owners | sortAlpha }}{{ $items = append $items (dict "key" (lower $m) "remote" (printf "programmes-core/owner-reads/%s/%s" $facility (lower $m))) }}{{ end }}
---
{{ include "medicuria.externalSecret" (dict "root" $root "name" (printf "%s-programmes-owners-%s" $prefix $facility) "refreshInterval" (printf "%ds" (int $p.ownerReads.refreshSeconds)) "deletionPolicy" "Delete" "items" $items) }}
{{- end }}
{{- end }}
{{- end -}}

{{/* Environment of the connections. Args: root, name, secretName. */}}
{{- define "medicuria.connectionEnv" -}}
{{- $root := .root -}}
{{- $v := $root.Values -}}
{{- $name := .name -}}
{{- $secretName := .secretName -}}
{{- range $key, $e := include "medicuria.evidenceIssuers" $root | fromYaml }}
{{- if eq $e.service $name }}
# {{ $e.module }} evidence issuer: its own restricted login on the same database, and the Ed25519 key that signs each issued proof.
- {name: MEDICURIA_{{ $e.prefix }}_EVIDENCE_ISSUER_JDBC_URL, value: {{ include "medicuria.jdbc" (dict "root" $root "db" $e.db) | quote }}}
- {name: MEDICURIA_{{ $e.prefix }}_EVIDENCE_ISSUER_USERNAME, value: {{ $e.role }}}
- name: MEDICURIA_{{ $e.prefix }}_EVIDENCE_ISSUER_PASSWORD
  valueFrom:
    secretKeyRef: {name: {{ $secretName }}, key: evidence-issuer-db-password}
- {name: MEDICURIA_{{ $e.module }}_EVIDENCE_SIGNING_KEY_ID, value: {{ $e.signingKeyId | quote }}}
- {name: MEDICURIA_{{ $e.module }}_EVIDENCE_SIGNING_KEY_FILE, value: /run/medicuria/evidence-signing/key.pem}
{{- end }}
{{- end }}
{{- if and (eq $name "operations-core") $v.m37Provider.enabled }}
# M37 delivery provider (NotificationConfig). Unset: the dispatcher is fail-closed and the receipt endpoint refuses everything.
- {name: MEDICURIA_OPS_NOTIFY_PROVIDERNAME, value: {{ $v.m37Provider.name | quote }}}
- {name: MEDICURIA_OPS_NOTIFY_PROVIDERURL, value: {{ $v.m37Provider.url | quote }}}
- {name: MEDICURIA_OPS_NOTIFY_ALLOWEDHOSTS, value: {{ join "," $v.m37Provider.allowedHosts | quote }}}
- name: MEDICURIA_OPS_NOTIFY_BEARER
  valueFrom:
    secretKeyRef: {name: {{ $secretName }}, key: m37-provider-bearer}
{{- if $v.m37Provider.callbacks.enabled }}
- name: MEDICURIA_OPS_NOTIFY_CALLBACKKEYS
  valueFrom:
    secretKeyRef: {name: {{ $secretName }}, key: m37-provider-callback-keys}
{{- end }}
{{- end }}
{{- if and (eq $name "operations-core") $v.m37Roster.enabled }}
# M37 role recipients from the M02 on-duty roster (OnDutyRoster). Unset: every role message is held and escalated.
- {name: MEDICURIA_OPS_NOTIFY_ROSTERURL, value: {{ printf "https://%s" (index $v.services "scheduling-core").host | quote }}}
- {name: MEDICURIA_OPS_NOTIFY_ROSTERTOKENDIR, value: /run/medicuria/m37-roster}
- {name: MEDICURIA_OPS_NOTIFY_ROSTERTIMEOUTSECONDS, value: {{ int $v.m37Roster.timeoutSeconds | toString | quote }}}
{{- end }}
{{- if and (eq $name "insurance-core") $v.claimProgrammesRelay.enabled }}
{{- $r := $v.claimProgrammesRelay }}
{{- $p := index $v.services "programmes-core" }}
{{- $scopes := list }}{{ range $r.facilityIds }}{{ $scopes = append $scopes (printf "%s:%s" $v.cell.id .) }}{{ end }}
# M20 claim relay to programmes-core (ClaimProgrammesRelayConfig). Production never sends synthetic claims.
- {name: MEDICURIA_INSURANCE_PROGRAMMES_BASE_URL, value: {{ printf "https://%s" $p.host | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_TOKEN_ENDPOINT, value: {{ include "medicuria.tokenEndpoint" (dict "root" $root "for" "claimProgrammesRelay") | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_CLIENT_ID, value: {{ $r.clientId | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_CLIENT_SECRET_FILE, value: /run/medicuria/m20-relay/m20-programmes-client-secret}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_AUDIENCE, value: {{ $p.oidcAudience | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_SERVICE_ACTOR_ID, value: {{ $r.serviceActorId | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_SCOPES, value: {{ join "," $scopes | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_SYNTHETIC, value: "false"}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_MAX_ATTEMPTS, value: {{ int $r.maxAttempts | toString | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_BATCH, value: {{ int $r.batch | toString | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_BACKOFF_SECONDS, value: {{ int $r.backoffSeconds | toString | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_MAX_BACKOFF_SECONDS, value: {{ int $r.maxBackoffSeconds | toString | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_LEASE_SECONDS, value: {{ int $r.leaseSeconds | toString | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_INTERVAL_SECONDS, value: {{ int $r.intervalSeconds | toString | quote }}}
- {name: MEDICURIA_INSURANCE_PROGRAMMES_TIMEOUT_SECONDS, value: {{ int $r.timeoutSeconds | toString | quote }}}
{{- end }}
{{- if and (eq $name "insurance-core") $v.insuranceBillingLedger.enabled }}
{{- $o := index $v.services "operations-core" }}
# M20 to the M19 ledger. Without clientId the caller's own verified token is passed on.
- {name: MEDICURIA_INSURANCE_BILLING_LEDGER_BASE_URL, value: {{ printf "https://%s" $o.host | quote }}}
{{- with $v.insuranceBillingLedger.clientId }}
- {name: MEDICURIA_INSURANCE_BILLING_LEDGER_TOKEN_ENDPOINT, value: {{ include "medicuria.tokenEndpoint" (dict "root" $root "for" "insuranceBillingLedger") | quote }}}
- {name: MEDICURIA_INSURANCE_BILLING_LEDGER_CLIENT_ID, value: {{ . | quote }}}
- {name: MEDICURIA_INSURANCE_BILLING_LEDGER_CLIENT_SECRET_FILE, value: /run/medicuria/m20-relay/m20-ledger-client-secret}
- {name: MEDICURIA_INSURANCE_BILLING_LEDGER_AUDIENCE, value: {{ $o.oidcAudience | quote }}}
{{- end }}
{{- end }}
{{- if eq $name "programmes-core" }}
{{- $p := index $v.services "programmes-core" }}
# Empty: no facility may send real data to OHN. A signed deployment authorization reference turns it on.
- {name: MEDICURIA_PROGRAMMES_REAL_DATA_AUTHORIZATION, value: {{ default "" $p.realDataAuthorization | quote }}}
- {name: MEDICURIA_PROGRAMMES_WORKER_ENABLED, value: {{ ternary "true" "false" (ne $p.workerEnabled false) | quote }}}
- {name: MEDICURIA_PROGRAMMES_SECRETS_DIR, value: /run/medicuria/ohn-secrets}
{{- if $p.ownerReads.enabled }}
- {name: MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR, value: /run/medicuria/programmes-owners}
{{- range $m, $host := include "medicuria.programmesOwners" $root | fromYaml }}
- {name: MEDICURIA_PROGRAMMES_OWNER_{{ $m }}_ORIGIN, value: {{ printf "https://%s" $host | quote }}}
{{- end }}
{{- end }}
{{- end }}
{{- end -}}

{{/* Volume mounts of the connections. Args: root, name. */}}
{{- define "medicuria.connectionMounts" -}}
{{- $root := .root -}}
{{- $v := $root.Values -}}
{{- range $key, $e := include "medicuria.evidenceIssuers" $root | fromYaml }}
{{- if eq $e.service $.name }}
- {name: evidence-signing, mountPath: /run/medicuria/evidence-signing, readOnly: true}
{{- end }}
{{- end }}
{{- if and (eq .name "operations-core") $v.m37Roster.enabled }}
- {name: m37-roster, mountPath: /run/medicuria/m37-roster, readOnly: true}
{{- end }}
{{- if and (eq .name "insurance-core") (or $v.claimProgrammesRelay.enabled (and $v.insuranceBillingLedger.enabled $v.insuranceBillingLedger.clientId)) }}
- {name: m20-relay, mountPath: /run/medicuria/m20-relay, readOnly: true}
{{- end }}
{{- if and (eq .name "programmes-core") (index $v.services "programmes-core").ownerReads.enabled }}
- {name: programmes-owners, mountPath: /run/medicuria/programmes-owners, readOnly: true}
{{- end }}
{{- end -}}

{{/* Volumes of the connections. Args: root, name, secretName. */}}
{{- define "medicuria.connectionVolumes" -}}
{{- $root := .root -}}
{{- $v := $root.Values -}}
{{- $prefix := include "medicuria.name" $root -}}
{{- range $key, $e := include "medicuria.evidenceIssuers" $root | fromYaml }}
{{- if eq $e.service $.name }}
- name: evidence-signing
  secret:
    secretName: {{ $.secretName }}
    defaultMode: 0440
    items:
      - {key: evidence-signing-key, path: key.pem}
{{- end }}
{{- end }}
{{- if and (eq .name "operations-core") $v.m37Roster.enabled }}
- name: m37-roster
  projected:
    defaultMode: 0440
    sources:
      {{- range $facility := $v.m37Roster.facilityIds }}
      - secret:
          name: {{ printf "%s-m37-roster-%s" $prefix $facility }}
          optional: true
          items:
            - {key: token, path: {{ printf "%s.jwt" $facility | quote }}}
      {{- end }}
{{- end }}
{{- if eq .name "insurance-core" }}
{{- $files := list }}
{{- if $v.claimProgrammesRelay.enabled }}{{ $files = append $files "m20-programmes-client-secret" }}{{ end }}
{{- if and $v.insuranceBillingLedger.enabled $v.insuranceBillingLedger.clientId }}{{ $files = append $files "m20-ledger-client-secret" }}{{ end }}
{{- if $files }}
- name: m20-relay
  secret:
    secretName: {{ $.secretName }}
    defaultMode: 0440
    items:
      {{- range $files }}
      - {key: {{ . }}, path: {{ . }}}
      {{- end }}
{{- end }}
{{- end }}
{{- $p := index $v.services "programmes-core" }}
{{- if and (eq .name "programmes-core") $p.ownerReads.enabled }}
{{- $owners := include "medicuria.programmesOwners" $root | fromYaml }}
- name: programmes-owners
  projected:
    defaultMode: 0440
    sources:
      {{- range $facility := $p.ownerReads.facilityIds }}
      - secret:
          name: {{ printf "%s-programmes-owners-%s" $prefix $facility }}
          optional: true
          items:
            {{- range $m := keys $owners | sortAlpha }}
            - {key: {{ lower $m }}, path: {{ printf "%s.%s.jwt" $facility $m | quote }}}
            {{- end }}
      {{- end }}
{{- end }}
{{- end -}}

{{/* Provision manifest lines and admin secret items for the evidence issuer logins. Args: root. Output: YAML {lines, items}. */}}
{{- define "medicuria.evidenceIssuerProvision" -}}
{{- $lines := "" -}}
{{- $items := list -}}
{{- range $key, $e := include "medicuria.evidenceIssuers" . | fromYaml -}}
{{- $lines = printf "%smedicuria_%s|medicuria_%s_migrator|%s\n" $lines $e.db $e.db $e.role -}}
{{- $items = append $items (dict "key" $e.role "remote" (printf "%s/evidence-issuer-db-password" $e.service)) -}}
{{- end -}}
{{- toYaml (dict "lines" $lines "items" $items) -}}
{{- end -}}

{{/* Pod placement: spread replicas of one workload over nodes and zones. Required in the distributed profile, preferred otherwise. Args: root, name. */}}
{{- define "medicuria.placement" -}}
{{- $p := .root.Values.placement -}}
affinity:
  podAntiAffinity:
    {{- if eq .root.Values.deploymentProfile "distributed" }}
    requiredDuringSchedulingIgnoredDuringExecution:
      - topologyKey: {{ $p.nodeTopologyKey }}
        labelSelector:
          matchLabels: {{- include "medicuria.selector" . | nindent 12 }}
    {{- else }}
    preferredDuringSchedulingIgnoredDuringExecution:
      - weight: 100
        podAffinityTerm:
          topologyKey: {{ $p.nodeTopologyKey }}
          labelSelector:
            matchLabels: {{- include "medicuria.selector" . | nindent 14 }}
    {{- end }}
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: {{ $p.zoneTopologyKey }}
    whenUnsatisfiable: ScheduleAnyway
    labelSelector:
      matchLabels: {{- include "medicuria.selector" . | nindent 8 }}
{{- with $p.nodeSelector }}
nodeSelector: {{- toYaml . | nindent 2 }}
{{- end }}
{{- with $p.tolerations }}
tolerations: {{- toYaml . | nindent 2 }}
{{- end }}
{{- end -}}
