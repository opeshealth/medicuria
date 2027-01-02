#!/bin/sh
# SYNTHETIC test stack only. Per-stack values for the service links added in rounds 2 and 3 (2026-12-19). Random per stack, never committed:
#   portal-core   M32 consent check before a release to the patient (MEDICURIA_PORTAL_PRIVACY_*, client with m32:policy_evaluate and m32:case_create) and
#                 M02 facility zone and appointment history (MEDICURIA_PORTAL_SCHEDULING_*, client with m02:read, m02:read_patient, m02:cancel);
#   hr-payroll-core  the staff card QR signing key (MEDICURIA_HR_CARD_SIGNING_KEY);
#   operations-core  the deployment facility of the public letterhead (MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_CELL/FACILITY);
#   insurance-core and referrals-core  M37 reminder relays (MEDICURIA_INSURANCE_REMINDERS_*, MEDICURIA_REFERRALS_REMINDERS_*): one service
#                 principal each with m37:create (issuer client plus operations workforce grant), and the role routes their reminders go to
#                 (m37-seed/role-routes.json, applied by init/seed-m37-routing.mjs);
#   specialty-core  recorded sessions to billing (MEDICURIA_SPECIALTY_BILLING_*): one principal with m19:session_capture;
#   clinical-core  the caesarean call to theatre (MEDICURIA_M14_REQUESTS_*): one principal with m14:request (plus its operations workforce grant);
#                 the end of check-in proofs and appointments (MEDICURIA_M01_SCHEDULING_*): one principal with m02:proof_revoke;
#                 the end of portal access after a death (MEDICURIA_M01_PORTAL_*): one principal with m18:death_mark;
#                 doses given on the wards to the stores, for the stock of the departments (MEDICURIA_M09_STOCK_*): one principal with m22:dose_use
#                 (plus its operations workforce grant);
#                 merged and restored patient records to the programmes service (MEDICURIA_M01_PROGRAMMES_*): one principal with
#                 programmes:outbox:command;
#   portal-core  a patient's portal choices to the chart and the SMS sender (MEDICURIA_PORTAL_EVENT_RELAY_*): one principal per receiver, with
#                 portal.consent.feed at clinical-core and m37:consent_feed at operations-core, and the login medicuria_portal_dispatcher that
#                 reads the portal's outbox (init/db-init.sh makes it on a new stack, init/portal-dispatcher.sh on an existing one);
#   staff-signin  notices about staff accounts to M37 (MEDICURIA_SIGNIN_NOTICES_*, compose.staff-signin.yaml): one principal with m37:create;
#   programmes-core  whether a claim on an insurer's remittance exists (MEDICURIA_PROGRAMMES_OWNER_M20_ORIGIN): one principal with m20:read;
#   hr-payroll-core, scheduling-core and portal-core  notices to staff (MEDICURIA_HR_NOTICES_*, MEDICURIA_SCHEDULING_NOTICES_*,
#                 MEDICURIA_PORTAL_STAFF_NOTICES_*): one principal each with m37:create.
# The static halves (addresses, client ids, audiences, timings) are in compose.e2e.yaml; only secrets and stack ids are written here.
# Usage: round3-links.sh [secrets-root]. Idempotent. Run by secrets.sh on a new stack and by refresh-personas.sh on an existing one; then restart
# oidc-issuer (it reads service_clients at start), run refresh-ops-grants.sh in the seed container, m37-seed, and recreate the five services.
set -eu
umask 077
OUT=${1:-/secrets}
[ -f "$OUT/issuer/service_clients" ] && [ -f "$OUT/issuer/personas.txt" ] || { echo "no synthetic secrets in $OUT" >&2; exit 1; }
hex() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
uuid() { cat /proc/sys/kernel/random/uuid; }
nl() { [ ! -s "$1" ] || [ -z "$(tail -c1 "$1")" ] || echo >> "$1"; }
LINE=$(grep '^medicuria-synthetic-m11-alerts|' "$OUT/issuer/service_clients" | head -n1)
CELL=$(printf '%s' "$LINE" | cut -d'|' -f4); FACILITY=$(printf '%s' "$LINE" | cut -d'|' -f5)
[ -n "$CELL" ] && [ -n "$FACILITY" ] || { echo "cell and facility not found" >&2; exit 1; }
mkdir -p "$OUT/portal-core" "$OUT/hr-payroll-core" "$OUT/operations-core" "$OUT/insurance-core" "$OUT/referrals-core" "$OUT/m37-seed" "$OUT/seed"
for f in portal-core hr-payroll-core operations-core insurance-core referrals-core; do touch "$OUT/$f/service.env"; nl "$OUT/$f/service.env"; done
nl "$OUT/issuer/service_clients"; touch "$OUT/seed/ops_grants.txt"; nl "$OUT/seed/ops_grants.txt"
# also <client id> <right>: a right a service client was given later, for a stack that already has the client. Its issuer line and, where it has one,
# its operations grant get the right once; everything else stays. The files are written in place, so owner and mode stay.
also() {
  a=$(awk -F'|' -v c="$1" '$1==c{print $7;exit}' "$OUT/issuer/service_clients"); [ -n "$a" ] || return 0
  for f in "$OUT/issuer/service_clients" "$OUT/seed/ops_grants.txt"; do
    t=$(mktemp)
    awk -F'|' -v OFS='|' -v c="$1" -v a="$a" -v r="$2" '{n=$1==c?6:$1==a?2:0; if(n&&!index(","$n",",","r","))$n=$n","r; print}' "$f" > "$t"
    cat "$t" > "$f"; rm -f "$t"
  done
}

# Portal: two clients, secrets in service.env (portal-core reads MEDICURIA_PORTAL_*_CLIENT_SECRET from its environment).
if ! grep -q '^medicuria-synthetic-m18-privacy|' "$OUT/issuer/service_clients"; then
  S=$(hex)
  printf 'medicuria-synthetic-m18-privacy|%s|medicuria-synthetic-privacy|%s|%s|m32:policy_evaluate,m32:case_create|%s\n' "$S" "$CELL" "$FACILITY" "$(uuid)" >> "$OUT/issuer/service_clients"
  printf '[ -z "${MEDICURIA_PORTAL_PRIVACY_BASE_URL:-}" ] || export MEDICURIA_PORTAL_PRIVACY_CLIENT_SECRET=\047%s\047\n' "$S" >> "$OUT/portal-core/service.env"
fi
# A patient's request for a copy of the record opens a case at privacy-core (portal V561): the client may open one, under one fixed account id
# (a repeat is recognised by it), and portal-core knows which hospital it serves. Also for a stack made before this.
if ! grep '^medicuria-synthetic-m18-privacy|' "$OUT/issuer/service_clients" | grep -q 'm32:case_create'; then
  t=$(mktemp); sed "/^medicuria-synthetic-m18-privacy|/s/m32:policy_evaluate.*\$/m32:policy_evaluate,m32:case_create|$(uuid)/" "$OUT/issuer/service_clients" > "$t"
  cat "$t" > "$OUT/issuer/service_clients"; rm -f "$t"
fi
if ! grep -q 'MEDICURIA_PORTAL_PRIVACY_CELL_ID' "$OUT/portal-core/service.env"; then
  printf "export MEDICURIA_PORTAL_PRIVACY_CELL_ID='%s'\nexport MEDICURIA_PORTAL_PRIVACY_FACILITY_ID='%s'\n" "$CELL" "$FACILITY" >> "$OUT/portal-core/service.env"
fi
if ! grep -q '^medicuria-synthetic-m18-scheduling|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid)
  printf 'medicuria-synthetic-m18-scheduling|%s|medicuria-synthetic-scheduling|%s|%s|m02:read,m02:read_patient|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '[ -z "${MEDICURIA_PORTAL_SCHEDULING_BASE_URL:-}" ] || export MEDICURIA_PORTAL_SCHEDULING_CLIENT_SECRET=\047%s\047\n' "$S" >> "$OUT/portal-core/service.env"
fi

# A booking the patient cancels in the portal is cancelled in the hospital's appointments too, so the place is free again.
also medicuria-synthetic-m18-scheduling m02:cancel

# Portal patient files (portal V350 -> operations document store V1140): a service principal with documents:read and documents:attach only
# (issuer client plus operations workforce grant). portal-core checks the thread is the patient's own before every call.
if ! grep -q '^medicuria-synthetic-m18-documents|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid)
  printf 'medicuria-synthetic-m18-documents|%s|medicuria-synthetic-operations|%s|%s|documents:read,documents:attach,documents:kind_portal_message|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '[ -z "${MEDICURIA_PORTAL_DOCUMENTS_BASE_URL:-}" ] || export MEDICURIA_PORTAL_DOCUMENTS_CLIENT_SECRET=\047%s\047\n' "$S" >> "$OUT/portal-core/service.env"
  printf '%s|documents:read,documents:attach,documents:kind_portal_message\n' "$A" >> "$OUT/seed/ops_grants.txt"
fi
# A stack made before the kinds of file existed: the portal names its own kind, or the document store opens nothing for it.
A=$(sed -n 's/^medicuria-synthetic-m18-documents|.*|\([^|]*\)$/\1/p' "$OUT/issuer/service_clients" | head -n1)
for f in "$OUT/issuer/service_clients" "$OUT/seed/ops_grants.txt"; do
  [ -n "$A" ] && [ -f "$f" ] && grep "$A" "$f" | grep -qv 'documents:kind_portal_message' || continue
  t=$(mktemp); sed "/$A/s/documents:read,documents:attach\([|]\|\$\)/documents:read,documents:attach,documents:kind_portal_message\1/" "$f" > "$t"; cat "$t" > "$f"; rm -f "$t"
done

# A document the hospital released to the patient opens in the portal. This right reads the released documents of one patient, no other.
also medicuria-synthetic-m18-documents documents:patient_portal_read

# Opt-in (owner rule 2026-12-20, only with MEDICURIA_TZ_FROM_M02=1, the demo; never live until the owner says yes).
# M02 facility time zone (the admin setting at M02-S05) for clinical-core, operations-core, hr-payroll-core and programmes-core: one client each
# with m02:read, like portal-core's. client id|service dir|how the secret is handed over (env: PREFIX_SCHEDULING_CLIENT_SECRET in service.env;
# file: scheduling_client_secret in the service's secrets folder). clinical-core also needs its service actor id (FacilityZone, ServiceReader).
if [ "${MEDICURIA_TZ_FROM_M02:-0}" = 1 ]; then
mkdir -p "$OUT/clinical-core" "$OUT/programmes-core"
for f in clinical-core programmes-core; do touch "$OUT/$f/service.env"; nl "$OUT/$f/service.env"; done
for spec in medicuria-synthetic-clinical-scheduling:clinical-core:file:MEDICURIA_FACILITY_ZONE_SCHEDULING \
            medicuria-synthetic-operations-scheduling:operations-core:env:MEDICURIA_OPERATIONS_SCHEDULING \
            medicuria-synthetic-hr-scheduling:hr-payroll-core:env:MEDICURIA_HR_SCHEDULING \
            medicuria-synthetic-programmes-scheduling:programmes-core:file:MEDICURIA_PROGRAMMES_SCHEDULING; do
  ID=${spec%%:*}; rest=${spec#*:}; DIR=${rest%%:*}; rest=${rest#*:}; HOW=${rest%%:*}; PFX=${rest#*:}
  grep -q "^$ID|" "$OUT/issuer/service_clients" && continue
  S=$(hex); A=$(uuid)
  printf '%s|%s|medicuria-synthetic-scheduling|%s|%s|m02:read|%s\n' "$ID" "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  if [ "$HOW" = file ]; then printf '%s' "$S" > "$OUT/$DIR/scheduling_client_secret"
  else printf '[ -z "${%s_BASE_URL:-}" ] || export %s_CLIENT_SECRET=\047%s\047\n' "$PFX" "$PFX" "$S" >> "$OUT/$DIR/service.env"; fi
  [ "$DIR" != clinical-core ] || printf "export %s_SERVICE_ACTOR_ID='%s'\n" "$PFX" "$A" >> "$OUT/$DIR/service.env"
done
chown -R 10001:10001 "$OUT/clinical-core/scheduling_client_secret" "$OUT/clinical-core/service.env" "$OUT/programmes-core/scheduling_client_secret" "$OUT/programmes-core/service.env" 2>/dev/null || true
fi

# What a patient chose on the portal reaches the chart (clinical-core) and the SMS sender (operations-core): portal-core PortalEventRelay. One
# principal per receiver with the single right to hand choices in; neither can read anything. clinical-core has its own claim contract, so its
# client names the tenant (field 8), and its roster says what the principal may do.
ROSTER="$OUT/clinical-core/roster.txt"
TENANT=$(sed -n 's/^grant\.1\.tenant=//p' "$ROSTER" 2>/dev/null | head -n1)
if [ -z "$TENANT" ]; then echo "no clinical roster: a patient's portal choices will not reach the chart" >&2
elif ! grep -q '^medicuria-synthetic-m18-chart-choices|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); nl "$ROSTER"
  N=$(($(sed -n 's/^grant\.\([0-9]*\)\.actor=.*/\1/p' "$ROSTER" | sort -n | tail -n1) + 1))
  printf '%s' "$S" > "$OUT/portal-core/chart_choices_client_secret"
  printf 'grant.%s.actor=%s\ngrant.%s.tenant=%s\ngrant.%s.facility=%s\ngrant.%s.capabilities=portal.consent.feed\ngrant.%s.patients=\ngrant.%s.facilityActive=true\ngrant.%s.shiftActive=true\ngrant.%s.revoked=false\n' \
    "$N" "$A" "$N" "$TENANT" "$N" "$FACILITY" "$N" "$N" "$N" "$N" "$N" >> "$ROSTER"
  printf 'medicuria-synthetic-m18-chart-choices|%s|medicuria-synthetic-clinical|%s|%s|portal.consent.feed|%s|%s\n' "$S" "$CELL" "$FACILITY" "$A" "$TENANT" >> "$OUT/issuer/service_clients"
fi
# Patients register themselves with the QR code of a consultation point: clinical-core records that arrival under one fixed account without any right.
# A stack made before 9 December has no such account, and self check-in then answers "not available here".
E="$OUT/clinical-core/service.env"
if [ -n "$TENANT" ] && ! grep -qs 'MEDICURIA_M03_SELF_CHECKIN_ACTOR_ID=' "$E"; then
  nl "$E"
  printf "export MEDICURIA_M03_SELF_CHECKIN_ACTOR_ID='%s'\nexport MEDICURIA_M03_SELF_CHECKIN_FACILITY_ID='%s'\nexport MEDICURIA_M03_SELF_CHECKIN_TENANT_ID='%s'\n" "$(uuid)" "$FACILITY" "$TENANT" >> "$E"
fi

# The pharmacy refused a prescription: the feed relay tells the medication service, and the prescriber gets a message (PrescriberNotices). One
# principal with the single right to report a refusal; it can read nothing. Asked for by the owner, 24 December 2026.
if [ -n "$TENANT" ] && ! grep -q '^medicuria-synthetic-m13-refusals|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); nl "$ROSTER"
  N=$(($(sed -n 's/^grant\.\([0-9]*\)\.actor=.*/\1/p' "$ROSTER" | sort -n | tail -n1) + 1))
  mkdir -p "$OUT/m13-feed-relay"
  printf '%s' "$S" > "$OUT/m13-feed-relay/refusals_client_secret"
  chown 10001:10001 "$OUT/m13-feed-relay/refusals_client_secret" 2>/dev/null || true
  printf 'grant.%s.actor=%s\ngrant.%s.tenant=%s\ngrant.%s.facility=%s\ngrant.%s.capabilities=pharmacy.refusal.feed\ngrant.%s.patients=\ngrant.%s.facilityActive=true\ngrant.%s.shiftActive=true\ngrant.%s.revoked=false\n' \
    "$N" "$A" "$N" "$TENANT" "$N" "$FACILITY" "$N" "$N" "$N" "$N" "$N" >> "$ROSTER"
  printf 'medicuria-synthetic-m13-refusals|%s|medicuria-synthetic-clinical|%s|%s|pharmacy.refusal.feed|%s|%s\n' "$S" "$CELL" "$FACILITY" "$A" "$TENANT" >> "$OUT/issuer/service_clients"
fi
if ! grep -q '^medicuria-synthetic-m18-sms-choices|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid)
  printf '%s' "$S" > "$OUT/portal-core/sms_choices_client_secret"
  printf '%s|m37:consent_feed\n' "$A" >> "$OUT/seed/ops_grants.txt"
  printf 'medicuria-synthetic-m18-sms-choices|%s|medicuria-synthetic-operations|%s|%s|m37:consent_feed|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
fi
# The relay's own database login: it reads the portal's outbox and changes delivery state only (portal V340).
if [ -f "$OUT/db/helper_roles" ] && ! grep -q '^medicuria_portal_dispatcher ' "$OUT/db/helper_roles"; then
  nl "$OUT/db/helper_roles"; printf 'medicuria_portal_dispatcher %s\n' "$(hex)" >> "$OUT/db/helper_roles"
fi
if [ -f "$OUT/db/helper_roles" ]; then sed -n 's/^medicuria_portal_dispatcher //p' "$OUT/db/helper_roles" | tr -d '\n' > "$OUT/portal-core/dispatcher_password"; fi

# HR staff card signing key (at least 32 characters).
grep -q 'MEDICURIA_HR_CARD_SIGNING_KEY=' "$OUT/hr-payroll-core/service.env" ||
  printf "export MEDICURIA_HR_CARD_SIGNING_KEY='%s'\n" "$(hex)" >> "$OUT/hr-payroll-core/service.env"

# Public hospital identity: the stack's one facility (a stack made before the M19 capture values has no fallback).
grep -q 'MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_CELL=' "$OUT/operations-core/service.env" ||
  printf "export MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_CELL='%s' MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_FACILITY='%s'\n" "$CELL" "$FACILITY" >> "$OUT/operations-core/service.env"

# The pharmacy reads the medicines list (M30) with the signed-in person's own rights, so a batch saved under a product code is found when its
# medicine is prescribed. Only where the pharmacy already exchanges tokens; both files are written in place, so owner and mode stay.
if grep -q 'MEDICURIA_M13_TOKEN_EXCHANGE_ENDPOINT=' "$OUT/pharmacy-core/service.env" 2>/dev/null && grep -q '^medicuria-synthetic-m13-release|' "$OUT/issuer/exchange_clients" 2>/dev/null; then
  f="$OUT/issuer/exchange_clients"; t=$(mktemp)
  sed '/^medicuria-synthetic-m13-release|/{/medicuria-synthetic-content/!s/$/,medicuria-synthetic-content/}' "$f" > "$t"; cat "$t" > "$f"; rm -f "$t"
  f="$OUT/pharmacy-core/service.env"; [ -z "$(tail -c1 "$f")" ] || echo >> "$f"
  grep -q 'MEDICURIA_M13_M30_BASE_URL=' "$f" ||
    echo "export MEDICURIA_M13_M30_BASE_URL='https://content-api-synthetic.test:8443' MEDICURIA_M13_M30_AUDIENCE='medicuria-synthetic-content'" >> "$f"
fi

# The pharmacy asks billing whether a prescription is paid before it hands the medicine over, again with the signed-in person's own rights.
if grep -q 'MEDICURIA_M13_TOKEN_EXCHANGE_ENDPOINT=' "$OUT/pharmacy-core/service.env" 2>/dev/null && grep -q '^medicuria-synthetic-m13-release|' "$OUT/issuer/exchange_clients" 2>/dev/null; then
  f="$OUT/issuer/exchange_clients"; t=$(mktemp)
  sed '/^medicuria-synthetic-m13-release|/{/medicuria-synthetic-operations/!s/$/,medicuria-synthetic-operations/}' "$f" > "$t"; cat "$t" > "$f"; rm -f "$t"
  f="$OUT/pharmacy-core/service.env"; [ -z "$(tail -c1 "$f")" ] || echo >> "$f"
  grep -q 'MEDICURIA_M13_M19_BASE_URL=' "$f" ||
    echo "export MEDICURIA_M13_M19_BASE_URL='https://ops-api-synthetic.test:8443' MEDICURIA_M13_M19_AUDIENCE='medicuria-synthetic-operations'" >> "$f"
fi

# Reminder relays: client id|service dir|env prefix.
for spec in medicuria-synthetic-m20-reminders:insurance-core:MEDICURIA_INSURANCE_REMINDERS medicuria-synthetic-m16-reminders:referrals-core:MEDICURIA_REFERRALS_REMINDERS; do
  ID=${spec%%:*}; rest=${spec#*:}; DIR=${rest%%:*}; PFX=${rest#*:}
  grep -q "^$ID|" "$OUT/issuer/service_clients" && continue
  S=$(hex); A=$(uuid)
  printf '%s|%s|medicuria-synthetic-operations|%s|%s|m37:create|%s\n' "$ID" "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/$DIR/reminders_client_secret"
  printf "export %s_SERVICE_ACTOR_ID='%s' %s_SCOPES='%s:%s'\n" "$PFX" "$A" "$PFX" "$CELL" "$FACILITY" >> "$OUT/$DIR/service.env"
  printf '%s|m37:create\n' "$A" >> "$OUT/seed/ops_grants.txt"
done
# The same account asks for the ambulance of a referral at M25. This right only makes a request; the transport office decides on it.
also medicuria-synthetic-m16-reminders m25:request

# Staff account requests (staff-signin StaffNoticeSender): its own principal with m37:create only. Human Resources hear that an account waits
# for their approval, and the administrator hears the answer.
if ! grep -q '^medicuria-synthetic-m33-notices|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); mkdir -p "$OUT/staff-signin"
  printf 'medicuria-synthetic-m33-notices|%s|medicuria-synthetic-operations|%s|%s|m37:create|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/staff-signin/notices_client_secret"
  printf '%s|m37:create\n' "$A" >> "$OUT/seed/ops_grants.txt"
fi
chown 10001:10001 "$OUT/staff-signin" "$OUT/staff-signin/notices_client_secret" 2>/dev/null || true

# A session recorded in a specialty clinic reaches the bill (specialty-core SpecialtySessionRelay): its own principal with m19:session_capture only.
if ! grep -q '^medicuria-synthetic-m17-sessions|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); mkdir -p "$OUT/specialty-core"; touch "$OUT/specialty-core/service.env"; nl "$OUT/specialty-core/service.env"
  printf 'medicuria-synthetic-m17-sessions|%s|medicuria-synthetic-operations|%s|%s|m19:session_capture|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/specialty-core/billing_client_secret"
  printf "export MEDICURIA_SPECIALTY_BILLING_SERVICE_ACTOR_ID='%s' MEDICURIA_SPECIALTY_BILLING_SCOPES='%s:%s'\n" "$A" "$CELL" "$FACILITY" >> "$OUT/specialty-core/service.env"
  printf '%s|m19:session_capture\n' "$A" >> "$OUT/seed/ops_grants.txt"
fi
chown 10001:10001 "$OUT/specialty-core/billing_client_secret" "$OUT/specialty-core/service.env" 2>/dev/null || true

# Sessions billing does not take (specialty-core SpecialtySessionNotices) and records that do not reach the activity log (audit-relay FaultNotices) are told
# to the hospital management. The same for decisions of Human Resources (hr-payroll-core DecisionNoticeWorker), appointments that lost their doctor
# (scheduling-core DeskNotices) and what patients write in the portal (portal-core PortalStaffNotices). One principal each, with m37:create only;
# a service without its secret file starts all the same and its notices wait. Referrals and insurance tell their faults over the reminder
# principals above. client id:service dir
for spec in medicuria-synthetic-m17-notices:specialty-core medicuria-synthetic-m34-notices:audit-relay medicuria-synthetic-m24-notices:hr-payroll-core \
            medicuria-synthetic-m02-notices:scheduling-core medicuria-synthetic-m18-notices:portal-core; do
  ID=${spec%%:*}; DIR=${spec#*:}
  if ! grep -q "^$ID|" "$OUT/issuer/service_clients"; then
    S=$(hex); A=$(uuid); mkdir -p "$OUT/$DIR"
    printf '%s|%s|medicuria-synthetic-operations|%s|%s|m37:create|%s\n' "$ID" "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
    printf '%s' "$S" > "$OUT/$DIR/notices_client_secret"
    printf '%s|m37:create\n' "$A" >> "$OUT/seed/ops_grants.txt"
  fi
  chown 10001:10001 "$OUT/$DIR/notices_client_secret" 2>/dev/null || true
done

# A caesarean call of the labour ward opens the theatre request (clinical-core CaesareanTheatreRelay): its own principal with m14:request only.
if ! grep -q '^medicuria-synthetic-m14-requests|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); mkdir -p "$OUT/clinical-core"; touch "$OUT/clinical-core/service.env"; nl "$OUT/clinical-core/service.env"
  printf 'medicuria-synthetic-m14-requests|%s|medicuria-synthetic-operations|%s|%s|m14:request|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/clinical-core/m14_requests_client_secret"
  printf "export MEDICURIA_M14_REQUESTS_SERVICE_ACTOR_ID='%s'\n" "$A" >> "$OUT/clinical-core/service.env"
  printf '%s|m14:request\n' "$A" >> "$OUT/seed/ops_grants.txt"
fi
chown 10001:10001 "$OUT/clinical-core/m14_requests_client_secret" "$OUT/clinical-core/service.env" 2>/dev/null || true

# A corrected identity or a recorded death reaches scheduling (clinical-core PatientProofRevocationRelay): its own principal with m02:proof_revoke only.
if ! grep -q '^medicuria-synthetic-m01-scheduling|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); mkdir -p "$OUT/clinical-core"; touch "$OUT/clinical-core/service.env"; nl "$OUT/clinical-core/service.env"
  printf 'medicuria-synthetic-m01-scheduling|%s|medicuria-synthetic-scheduling|%s|%s|m02:proof_revoke|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/clinical-core/m01_scheduling_client_secret"
  printf "export MEDICURIA_M01_SCHEDULING_SERVICE_ACTOR_ID='%s'\n" "$A" >> "$OUT/clinical-core/service.env"
fi
chown 10001:10001 "$OUT/clinical-core/m01_scheduling_client_secret" "$OUT/clinical-core/service.env" 2>/dev/null || true

# A recorded death, or its correction, reaches the patient portal (the same relay): the patient's account and the family's access close, or open again.
# Its own principal with m18:death_mark only: it reads nothing. MEDICURIA_M01_SCHEDULING_* above must be set too, one relay serves both.
if ! grep -q '^medicuria-synthetic-m01-portal|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); mkdir -p "$OUT/clinical-core"; touch "$OUT/clinical-core/service.env"; nl "$OUT/clinical-core/service.env"
  printf 'medicuria-synthetic-m01-portal|%s|medicuria-synthetic-portal|%s|%s|m18:death_mark|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/clinical-core/m01_portal_client_secret"
  printf "export MEDICURIA_M01_PORTAL_SERVICE_ACTOR_ID='%s'\n" "$A" >> "$OUT/clinical-core/service.env"
fi
chown 10001:10001 "$OUT/clinical-core/m01_portal_client_secret" "$OUT/clinical-core/service.env" 2>/dev/null || true

# A recorded death, and a merged or restored record, reach theatre, the blood bank and transport (the same two relays): one principal with
# m37:patient_facts only, and its grant in the operations service.
if ! grep -q '^medicuria-synthetic-m01-operations|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); mkdir -p "$OUT/clinical-core"; touch "$OUT/clinical-core/service.env"; nl "$OUT/clinical-core/service.env"
  printf 'medicuria-synthetic-m01-operations|%s|medicuria-synthetic-operations|%s|%s|m37:patient_facts|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/clinical-core/m01_operations_client_secret"
  printf "export MEDICURIA_M01_OPERATIONS_SERVICE_ACTOR_ID='%s'\n" "$A" >> "$OUT/clinical-core/service.env"
  printf '%s|m37:patient_facts\n' "$A" >> "$OUT/seed/ops_grants.txt"
fi
chown 10001:10001 "$OUT/clinical-core/m01_operations_client_secret" "$OUT/clinical-core/service.env" 2>/dev/null || true

# A dose given on a ward lowers the stock of its department at the stores (clinical-core DoseStockRelay): its own principal with m22:dose_use only,
# and its grant in the operations service. It reads nothing there.
if ! grep -q '^medicuria-synthetic-m09-stock|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); mkdir -p "$OUT/clinical-core"; touch "$OUT/clinical-core/service.env"; nl "$OUT/clinical-core/service.env"
  printf 'medicuria-synthetic-m09-stock|%s|medicuria-synthetic-operations|%s|%s|m22:dose_use|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/clinical-core/m09_stock_client_secret"
  printf "export MEDICURIA_M09_STOCK_SERVICE_ACTOR_ID='%s'\n" "$A" >> "$OUT/clinical-core/service.env"
  printf '%s|m22:dose_use\n' "$A" >> "$OUT/seed/ops_grants.txt"
fi
chown 10001:10001 "$OUT/clinical-core/m09_stock_client_secret" "$OUT/clinical-core/service.env" 2>/dev/null || true

# What a department receives or sends back of a medicine changes the stock of the pharmacy (operations-core MedicineSupplyRelay): its own principal with
# pharmacy.department_supply only. It reads nothing there. The address, the client and the audience stand in compose.e2e.yaml.
if ! grep -q '^medicuria-synthetic-m22-pharmacy|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); nl "$OUT/operations-core/service.env"
  printf 'medicuria-synthetic-m22-pharmacy|%s|medicuria-synthetic-pharmacy|%s|%s|pharmacy.department_supply|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf "export MEDICURIA_M22_PHARMACY_CLIENT_SECRET='%s' MEDICURIA_M22_PHARMACY_CELL='%s' MEDICURIA_M22_PHARMACY_FACILITY='%s'\n" "$S" "$CELL" "$FACILITY" >> "$OUT/operations-core/service.env"
fi

# A merged or restored patient record is told to the programmes service (clinical-core PatientOhnMergeRelay): its own principal with
# programmes:outbox:command only. Nothing leaves the hospital by this: the notice waits in the exchange until two people activate a connection there.
if ! grep -q '^medicuria-synthetic-m01-programmes|' "$OUT/issuer/service_clients"; then
  S=$(hex); A=$(uuid); mkdir -p "$OUT/clinical-core"; touch "$OUT/clinical-core/service.env"; nl "$OUT/clinical-core/service.env"
  printf 'medicuria-synthetic-m01-programmes|%s|medicuria-synthetic-programmes|%s|%s|programmes:outbox:command|%s\n' "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
  printf '%s' "$S" > "$OUT/clinical-core/m01_programmes_client_secret"
  printf "export MEDICURIA_M01_PROGRAMMES_SERVICE_ACTOR_ID='%s'\n" "$A" >> "$OUT/clinical-core/service.env"
fi
chown 10001:10001 "$OUT/clinical-core/m01_programmes_client_secret" "$OUT/clinical-core/service.env" 2>/dev/null || true

# The rota HR publishes (m24:shift_authority_read, nothing else): scheduling-core copies it into its roster (M24RosterSync) and operations-core reads
# who is on duty for urgent alerts. One client each; the clinical-peer-tokens worker keeps both tokens fresh (recreate it after a first run).
PEERS="$OUT/clinical-peer-tokens/clients.json"
if [ -f "$PEERS" ]; then
  for spec in m02-rota:scheduling-core m37-rota:operations-core; do
    DIR=${spec%%:*}; SVC=${spec##*:}; ID=medicuria-synthetic-$DIR
    ! grep -q "^$ID|" "$OUT/issuer/service_clients" || continue
    S=$(hex); A=$(uuid)
    printf '%s|%s|medicuria-synthetic-hr|%s|%s|m24:shift_authority_read|%s\n' "$ID" "$S" "$CELL" "$FACILITY" "$A" >> "$OUT/issuer/service_clients"
    sed "s#]}\$#,{\"dir\":\"$DIR\",\"client\":\"$ID\",\"secret\":\"$S\",\"audience\":\"medicuria-synthetic-hr\"}]}#" "$PEERS" > "$PEERS.new" && cat "$PEERS.new" > "$PEERS" && rm -f "$PEERS.new"
    [ "$SVC" != scheduling-core ] || { touch "$OUT/$SVC/service.env"; nl "$OUT/$SVC/service.env"
      printf "export MEDICURIA_SCHEDULING_M24ROSTER_SERVICEACTORID='%s' MEDICURIA_SCHEDULING_CELLID='%s'\n" "$A" "$CELL" >> "$OUT/$SVC/service.env"
      chown 10001:10001 "$OUT/$SVC/service.env" 2>/dev/null || true; }
  done
  # Remittance matching (programmes-core OwnerRecords): is the claim on the insurer's advice a claim of this hospital? One client that may only read at
  # insurance-core (m20:read). Without it every remittance was refused with "try again later". Same worker, file <facility>.M20.jwt.
  ID=medicuria-synthetic-programmes-m20
  if ! grep -q "^$ID|" "$OUT/issuer/service_clients"; then
    S=$(hex)
    printf '%s|%s|medicuria-synthetic-insurance|%s|%s|m20:read|%s\n' "$ID" "$S" "$CELL" "$FACILITY" "$(uuid)" >> "$OUT/issuer/service_clients"
    sed "s#]}\$#,{\"dir\":\"programmes-owners\",\"module\":\"M20\",\"client\":\"$ID\",\"secret\":\"$S\",\"audience\":\"medicuria-synthetic-insurance\"}]}#" "$PEERS" > "$PEERS.new" && cat "$PEERS.new" > "$PEERS" && rm -f "$PEERS.new"
  fi
fi

# Who the reminders reach: role:INSURANCE_OFFICER -> the insurance officer job, role:REFERRAL_COORDINATOR -> the receptionist job (the referral
# desk, referralclerk). A job missing from this stack (pilot roles off) is left out; seed-m37-routing.mjs skips a role with nobody.
sub() { grep "^$1|" "$OUT/issuer/personas.txt" | head -n1 | cut -d'|' -f3; }
INS=$(sub jobinsuranceofficer); INS2=$(sub jobinsuranceofficer2); REF=$(sub jobreceptionist); REF2=$(sub jobreceptionist2)
# role:MAINTENANCE_TEAM hears of laboratory analyser faults (clinical-core LabNotificationRelay).
BIO=$(sub jobbiomedicalandfacilitiestechnician); BIO2=$(sub jobbiomedicalandfacilitiestechnician2); FAC=$(sub facilities)
list() { out=""; for v in "$@"; do [ -n "$v" ] && out="$out${out:+,}\"$v\""; done; printf '[%s]' "$out"; }
printf '[{"role":"INSURANCE_OFFICER","resourceCode":"SYN_INSURANCE_OFFICER","template":"M20_PAYER_CHASE","staff":%s,"bodies":{"en":"A payer is waiting to be chased ({{reference}}). Open the insurance register.","fr":"Un assureur doit etre relance ({{reference}}). Ouvrez le registre des assurances."}},{"role":"REFERRAL_COORDINATOR","resourceCode":"SYN_REFERRAL_COORDINATOR","template":"M16_REFERRAL_ANSWER","staff":%s,"bodies":{"en":"An urgent referral is waiting for an answer ({{reference}}). Open the referral register.","fr":"Une reference urgente attend une reponse ({{reference}}). Ouvrez le registre des references."}},{"role":"MAINTENANCE_TEAM","resourceCode":"SYN_MAINTENANCE_TEAM","template":"M11_ANALYSER_FAULT","staff":%s,"bodies":{"en":"The laboratory reports an analyser fault ({{reference}}). Open the maintenance register.","fr":"Le laboratoire signale une panne d automate ({{reference}}). Ouvrez le registre de maintenance."}}]\n' \
  "$(list "$INS" "$INS2")" "$(list "$REF" "$REF2")" "$(list "$BIO" "$BIO2" "$FAC")" > "$OUT/m37-seed/role-routes.json"

# Ownership as secrets.sh sets it: services uid 10001, the seed (postgres image) 999, the m37 seed 1000.
chown -R 10001:10001 "$OUT/portal-core" "$OUT/hr-payroll-core" "$OUT/operations-core" "$OUT/insurance-core" "$OUT/referrals-core" "$OUT/issuer/service_clients" 2>/dev/null || true
chown 999:999 "$OUT/seed/ops_grants.txt" 2>/dev/null || true
chown 1000:1000 "$OUT/m37-seed/role-routes.json" 2>/dev/null || true
echo "round 3 service links configured (restart oidc-issuer to read the new clients)"
