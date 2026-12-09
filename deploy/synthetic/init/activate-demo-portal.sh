#!/bin/sh
# SYNTHETIC stack only. Brings the demo patient's portal account (PORTALACCT, the "patient" persona) to ACTIVE through the same M18 lifecycle as the
# staff screens: invited by one person (seed.sh, the synthetic approver), identity checked by a second (portalverifier) and opened by a third
# (portalactivator). Safe to run again: an ACTIVE account is left alone; a SUSPENDED or CLOSED one is reported and never reopened here.
#
# Admin SQL, as seed.sh already uses for this one account (the portal has no synthetic token path into the seed container). Each step writes what
# PortalStore.step() writes: the guarded UPDATE (status, verified_by + identity_evidence_ref or activated_by, version+1, updated_at), one audit_events
# row with the same digest and one outbox row. The database guards still decide: m18_account_guard allows only INVITED->VERIFIED->ACTIVE with
# version+1, and the table checks refuse a verifier who invited or an activator who verified.
#
# New stack: seed.sh runs this after the invitation. Existing stack (after init/refresh-personas.sh wrote the two staff ids):
#   docker compose ... --profile tools run --rm --no-deps --entrypoint sh seed /init/activate-demo-portal.sh
set -eu
. /run/medicuria/ids.env
STAFF=/run/medicuria/portal-activation.env
[ -f "$STAFF" ] || { echo "portal activation: $STAFF is missing; run init/refresh-personas.sh (secrets-init) first" >&2; exit 1; }
. "$STAFF"
uuid_ok() { printf '%s' "$1" | grep -Eq '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'; }
for v in CELL FACILITY PATIENT APPROVER PORTALACCT PORTALVERIFIER PORTALACTIVATOR; do
  eval "x=\${$v:-}"; uuid_ok "$x" || { echo "portal activation: $v is not a synthetic id" >&2; exit 1; }
done
# Three different people, as the lifecycle requires (the database refuses otherwise; this says why before it does).
[ "$PORTALVERIFIER" != "$APPROVER" ] && [ "$PORTALACTIVATOR" != "$APPROVER" ] && [ "$PORTALACTIVATOR" != "$PORTALVERIFIER" ] || {
  echo "portal activation: inviter, verifier and activator must be three different people" >&2; exit 1; }
export PGHOST=postgres PGUSER=postgres PGPASSWORD="$(cat /run/medicuria/postgres_password)"
export PGOPTIONS="-c medicuria.synthetic_only=yes"
PSQL="psql -d portal_synthetic_test -v ON_ERROR_STOP=1 -q -v cell=$CELL -v facility=$FACILITY -v account=$PORTALACCT -v patient=$PATIENT -v inviter=$APPROVER -v verifier=$PORTALVERIFIER -v activator=$PORTALACTIVATOR"
status() { $PSQL -tA -c "SELECT status FROM medicuria_portal.accounts WHERE id='$PORTALACCT' AND cell_id='$CELL' AND facility_id='$FACILITY'"; }

before=$(status)
case "$before" in
  ACTIVE) echo "portal activation: demo patient account already ACTIVE"; exit 0 ;;
  SUSPENDED|CLOSED) echo "portal activation: demo patient account is $before; a staff decision reopens it, not this script" >&2; exit 1 ;;
esac

$PSQL <<'SQL'
BEGIN;
-- The invitation seed.sh makes on a new stack, if this stack never had it.
INSERT INTO medicuria_portal.accounts(id,cell_id,facility_id,subject_ref,inviter_id)
 SELECT :'account'::uuid,:'cell'::uuid,:'facility'::uuid,:'patient'::uuid,:'inviter'::uuid
 WHERE NOT EXISTS(SELECT 1 FROM medicuria_portal.accounts WHERE id=:'account'::uuid);
-- Identity check by the verifier (PortalStore.verifyAccount): INVITED -> VERIFIED.
WITH k AS (SELECT gen_random_uuid() AS command_id,gen_random_uuid() AS event_id),
s AS (
 UPDATE medicuria_portal.accounts SET status='VERIFIED',verified_by=:'verifier'::uuid,
  identity_evidence_ref='SYNTHETIC-DEMO identity check (demo patient, no real document)',
  version=version+1,updated_at=clock_timestamp()
 WHERE id=:'account'::uuid AND cell_id=:'cell'::uuid AND facility_id=:'facility'::uuid AND status='INVITED'
 RETURNING id,cell_id,facility_id,version),
e AS (
 INSERT INTO medicuria_portal.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256)
 SELECT k.event_id,s.cell_id,s.facility_id,'account',s.id,'VERIFY',s.version,:'verifier'::uuid,k.command_id,
  encode(sha256(convert_to('account|'||s.id||'|VERIFY|'||s.version||'|'||:'verifier'||'|'||k.command_id,'UTF8')),'hex')
 FROM s,k RETURNING event_id,cell_id,facility_id,aggregate_id,aggregate_version)
INSERT INTO medicuria_portal.outbox(event_id,cell_id,facility_id,aggregate_id,event_type,payload)
 SELECT event_id,cell_id,facility_id,aggregate_id,'m18.account.VERIFY',
  jsonb_build_object('aggregateId',aggregate_id::text,'action','VERIFY','version',aggregate_version)
 FROM e;
-- Opening by a third person (PortalStore.activateAccount): VERIFIED -> ACTIVE.
WITH k AS (SELECT gen_random_uuid() AS command_id,gen_random_uuid() AS event_id),
s AS (
 UPDATE medicuria_portal.accounts SET status='ACTIVE',activated_by=:'activator'::uuid,version=version+1,updated_at=clock_timestamp()
 WHERE id=:'account'::uuid AND cell_id=:'cell'::uuid AND facility_id=:'facility'::uuid AND status='VERIFIED'
 RETURNING id,cell_id,facility_id,version),
e AS (
 INSERT INTO medicuria_portal.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256)
 SELECT k.event_id,s.cell_id,s.facility_id,'account',s.id,'ACTIVATE',s.version,:'activator'::uuid,k.command_id,
  encode(sha256(convert_to('account|'||s.id||'|ACTIVATE|'||s.version||'|'||:'activator'||'|'||k.command_id,'UTF8')),'hex')
 FROM s,k RETURNING event_id,cell_id,facility_id,aggregate_id,aggregate_version)
INSERT INTO medicuria_portal.outbox(event_id,cell_id,facility_id,aggregate_id,event_type,payload)
 SELECT event_id,cell_id,facility_id,aggregate_id,'m18.account.ACTIVATE',
  jsonb_build_object('aggregateId',aggregate_id::text,'action','ACTIVATE','version',aggregate_version)
 FROM e;
COMMIT;
SQL

after=$(status)
[ "$after" = ACTIVE ] || { echo "portal activation: demo patient account is ${after:-missing}, not ACTIVE" >&2; exit 1; }
# Acting for oneself needs no proxy grant or other row: PortalStore.decide() allows it when the account is ACTIVE and its subject_ref is the
# patient asked for. So the complete state is this one row; check every field the lifecycle sets, and that it points at the demo patient.
complete=$($PSQL -tA -c "SELECT count(*) FROM medicuria_portal.accounts WHERE id='$PORTALACCT' AND cell_id='$CELL' AND facility_id='$FACILITY'
 AND status='ACTIVE' AND subject_ref='$PATIENT' AND inviter_id IS NOT NULL AND verified_by IS NOT NULL AND identity_evidence_ref IS NOT NULL
 AND activated_by IS NOT NULL AND version>=3")
[ "$complete" = 1 ] || { echo "portal activation: demo patient account is ACTIVE but not for patient $PATIENT, or a lifecycle field is missing" >&2; exit 1; }
echo "portal activation: demo patient account ${before:-new} -> ACTIVE"
