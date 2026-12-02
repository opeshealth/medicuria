-- MEDICURIA V004 (M38 only): a command is never APPLIED until its owning domain has confirmed the effect.
-- Before this migration a command at the current base was stored as APPLIED while only the record head moved; nothing consumes the outbox, so no
-- domain had seen it. Acceptance now stores ACCEPTED_PENDING_DOMAIN and reserves the next head version in accepted_version. Only a confirmation
-- from the owning domain produces APPLIED (with evidence) or REJECTED.
-- Rows recorded as APPLIED by the old code are moved to ACCEPTED_PENDING_DOMAIN: there is no evidence that any domain received them.
-- The earlier reconciliations rows are immutable history and stay as written.
-- Offline contracts are now unique per (operation_type, record_type), so the sync protocol can match both.
BEGIN;
ALTER TABLE medicuria_offline.contracts DROP CONSTRAINT contracts_cell_id_facility_id_operation_type_key;
ALTER TABLE medicuria_offline.contracts ADD CONSTRAINT contracts_operation_record_unique UNIQUE(cell_id,facility_id,operation_type,record_type);

ALTER TABLE medicuria_offline.audit_events ALTER COLUMN to_status TYPE varchar(32), ALTER COLUMN from_status TYPE varchar(32);

ALTER TABLE medicuria_offline.commands DROP CONSTRAINT commands_status_check;
ALTER TABLE medicuria_offline.commands
 ALTER COLUMN status TYPE varchar(32),
 ADD COLUMN accepted_version bigint,
 ADD COLUMN domain_ref varchar(160),
 ADD COLUMN domain_confirmed_by uuid,
 ADD COLUMN domain_confirmed_at timestamptz;

ALTER TABLE medicuria_offline.commands DISABLE TRIGGER commands_protect;
UPDATE medicuria_offline.commands
   SET status='ACCEPTED_PENDING_DOMAIN', accepted_version=applied_version, applied_version=NULL,
       outcome_code=CASE WHEN outcome_code='applied_merged' THEN 'accepted_pending_domain_merged' ELSE 'accepted_pending_domain' END, version=version+1
 WHERE status='APPLIED';
ALTER TABLE medicuria_offline.commands ENABLE TRIGGER commands_protect;

ALTER TABLE medicuria_offline.commands
 ADD CONSTRAINT commands_status_check CHECK(status IN ('ACCEPTED_PENDING_DOMAIN','APPLIED','CONFLICT','REJECTED','EXPIRED','RESOLVED')),
 ADD CONSTRAINT pending_has_reserved_version CHECK(status<>'ACCEPTED_PENDING_DOMAIN' OR (accepted_version IS NOT NULL AND applied_version IS NULL)),
 ADD CONSTRAINT applied_has_domain_evidence CHECK(status<>'APPLIED' OR (domain_ref IS NOT NULL AND domain_confirmed_by IS NOT NULL AND domain_confirmed_at IS NOT NULL)),
 ADD CONSTRAINT domain_confirmer_independent CHECK(domain_confirmed_by IS NULL OR domain_confirmed_by<>author_id);

-- the command content stays evidence; a pending command may only move to a domain's verdict; domain evidence is write-once
CREATE OR REPLACE FUNCTION medicuria_offline.protect_command() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR to_jsonb(NEW)-'status'-'outcome_code'-'applied_version'-'version'-'domain_ref'-'domain_confirmed_by'-'domain_confirmed_at'
      IS DISTINCT FROM to_jsonb(OLD)-'status'-'outcome_code'-'applied_version'-'version'-'domain_ref'-'domain_confirmed_by'-'domain_confirmed_at'
    OR (OLD.status IN ('APPLIED','REJECTED','EXPIRED','RESOLVED') AND NEW.status IS DISTINCT FROM OLD.status)
    OR (OLD.status='CONFLICT' AND NEW.status NOT IN ('CONFLICT','RESOLVED'))
    OR (OLD.status='ACCEPTED_PENDING_DOMAIN' AND NEW.status NOT IN ('ACCEPTED_PENDING_DOMAIN','APPLIED','REJECTED'))
    OR (OLD.domain_ref IS NOT NULL AND (NEW.domain_ref IS DISTINCT FROM OLD.domain_ref OR NEW.domain_confirmed_by IS DISTINCT FROM OLD.domain_confirmed_by OR NEW.domain_confirmed_at IS DISTINCT FROM OLD.domain_confirmed_at))
 THEN RAISE EXCEPTION 'm38_immutable_record: command envelopes are evidence' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
COMMIT;
