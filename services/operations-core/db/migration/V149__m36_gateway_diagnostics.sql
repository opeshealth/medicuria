-- V149 - M36-S05 "Run authorized diagnostic" (UI/UX Master v1.1 line 1041). Additive, M36-owned tables only. Apply after V140.
-- Operator request -> gateway pickup -> signed, correlated result through the EXISTING gateway report ingest. A request is never a result.
-- Results are signed with Ed25519 (RFC 8032). The key table ships EMPTY: without an approved gateway key no diagnostic can be requested.
-- Only PUBLIC keys are stored. The private key stays in the gateway. M36 stays behind the Issue #71 gate.
BEGIN;

-- 1. Gateway signing keys (maker-checker, one approved key per gateway). Content is immutable: m36_decision_guard (V140).
CREATE TABLE medicuria_operations.m36_gateway_keys(
 key_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, gateway_id uuid NOT NULL,
 public_key varchar(60) NOT NULL CHECK(public_key ~ '^MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=$'),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decision varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(decision IN('PENDING','APPROVED','REJECTED','RETIRED')),
 decided_by uuid, decided_at timestamptz,
 UNIQUE(cell_id,facility_id,gateway_id,key_id),
 FOREIGN KEY(cell_id,facility_id,gateway_id) REFERENCES medicuria_operations.m36_gateways(cell_id,facility_id,gateway_id),
 CONSTRAINT m36_gateway_key_decided_consistent CHECK((decision='PENDING')=(decided_by IS NULL AND decided_at IS NULL)),
 CONSTRAINT m36_gateway_key_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by)
);
CREATE UNIQUE INDEX m36_one_pending_gateway_key ON medicuria_operations.m36_gateway_keys(cell_id,facility_id,gateway_id) WHERE decision='PENDING';
CREATE UNIQUE INDEX m36_one_approved_gateway_key ON medicuria_operations.m36_gateway_keys(cell_id,facility_id,gateway_id) WHERE decision='APPROVED';
CREATE TRIGGER m36_gateway_key_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m36_gateway_keys
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_decision_guard();

-- 2. Diagnostic requests. REQUESTED -> PICKED_UP -> OBSERVED | FAILED; an open request past its deadline -> TIMED_OUT. Closed rows are final.
CREATE TABLE medicuria_operations.m36_gateway_diagnostics(
 diagnostic_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, gateway_id uuid NOT NULL,
 challenge char(64) NOT NULL CHECK(challenge ~ '^[0-9a-f]{64}$'),
 state varchar(10) NOT NULL DEFAULT 'REQUESTED' CHECK(state IN('REQUESTED','PICKED_UP','OBSERVED','FAILED','TIMED_OUT')),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 picked_up_by uuid, picked_up_at timestamptz,
 closed_at timestamptz,
 UNIQUE(cell_id,facility_id,gateway_id,diagnostic_id),
 FOREIGN KEY(cell_id,facility_id,gateway_id) REFERENCES medicuria_operations.m36_gateways(cell_id,facility_id,gateway_id),
 CONSTRAINT m36_diagnostic_window CHECK(expires_at>requested_at AND expires_at<=requested_at+interval '1 hour'),
 CONSTRAINT m36_diagnostic_pickup_pair CHECK((picked_up_by IS NULL)=(picked_up_at IS NULL)),
 CONSTRAINT m36_diagnostic_pickup_independent CHECK(picked_up_by IS NULL OR picked_up_by<>requested_by),
 CONSTRAINT m36_diagnostic_state_fields CHECK(
  (state='REQUESTED' AND picked_up_by IS NULL AND closed_at IS NULL)
  OR (state='PICKED_UP' AND picked_up_by IS NOT NULL AND closed_at IS NULL)
  OR (state IN('OBSERVED','FAILED') AND picked_up_by IS NOT NULL AND closed_at IS NOT NULL)
  OR (state='TIMED_OUT' AND closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX m36_one_open_diagnostic ON medicuria_operations.m36_gateway_diagnostics(cell_id,facility_id,gateway_id)
 WHERE state IN('REQUESTED','PICKED_UP');
CREATE INDEX m36_diagnostic_latest ON medicuria_operations.m36_gateway_diagnostics(cell_id,facility_id,gateway_id,requested_at DESC);

-- 3. A gateway report may answer at most one diagnostic, and then it must carry the signature that was verified.
ALTER TABLE medicuria_operations.m36_gateway_reports
 ADD COLUMN diagnostic_id uuid,
 ADD COLUMN signing_key_id uuid,
 ADD COLUMN signature varchar(88) CHECK(signature IS NULL OR signature ~ '^[A-Za-z0-9+/]{86}==$'),
 ADD CONSTRAINT m36_report_signed_when_correlated CHECK(
  (diagnostic_id IS NULL)=(signing_key_id IS NULL) AND (diagnostic_id IS NULL)=(signature IS NULL)),
 ADD CONSTRAINT m36_report_diagnostic_fk FOREIGN KEY(cell_id,facility_id,gateway_id,diagnostic_id)
  REFERENCES medicuria_operations.m36_gateway_diagnostics(cell_id,facility_id,gateway_id,diagnostic_id),
 ADD CONSTRAINT m36_report_key_fk FOREIGN KEY(cell_id,facility_id,gateway_id,signing_key_id)
  REFERENCES medicuria_operations.m36_gateway_keys(cell_id,facility_id,gateway_id,key_id);
CREATE UNIQUE INDEX m36_one_report_per_diagnostic ON medicuria_operations.m36_gateway_reports(diagnostic_id) WHERE diagnostic_id IS NOT NULL;

CREATE FUNCTION medicuria_operations.m36_diagnostic_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE st text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_diagnostic_history_immutable' USING ERRCODE='23000'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'REQUESTED' THEN RAISE EXCEPTION 'm36_diagnostic_must_start_requested' USING ERRCODE='23000'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m36_gateway_keys k WHERE k.cell_id=NEW.cell_id AND k.facility_id=NEW.facility_id
    AND k.gateway_id=NEW.gateway_id AND k.decision='APPROVED') THEN
   RAISE EXCEPTION 'm36_gateway_key_required' USING ERRCODE='23000';
  END IF;
  RETURN NEW;
 END IF;
 IF OLD.state IN('OBSERVED','FAILED','TIMED_OUT') THEN RAISE EXCEPTION 'm36_diagnostic_closed' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'state'-'picked_up_by'-'picked_up_at'-'closed_at') IS DISTINCT FROM (to_jsonb(OLD)-'state'-'picked_up_by'-'picked_up_at'-'closed_at')
    OR (OLD.state='PICKED_UP' AND (NEW.picked_up_by IS DISTINCT FROM OLD.picked_up_by OR NEW.picked_up_at IS DISTINCT FROM OLD.picked_up_at)) THEN
  RAISE EXCEPTION 'm36_diagnostic_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NEW.state='TIMED_OUT' THEN
  IF clock_timestamp()<OLD.expires_at OR NEW.picked_up_by IS DISTINCT FROM OLD.picked_up_by THEN
   RAISE EXCEPTION 'm36_diagnostic_not_expired' USING ERRCODE='23000';
  END IF;
  RETURN NEW;
 END IF;
 IF NOT ((OLD.state='REQUESTED' AND NEW.state='PICKED_UP') OR (OLD.state='PICKED_UP' AND NEW.state IN('OBSERVED','FAILED'))) THEN
  RAISE EXCEPTION 'm36_diagnostic_transition_denied' USING ERRCODE='23000';
 END IF;
 IF clock_timestamp()>=OLD.expires_at THEN RAISE EXCEPTION 'm36_diagnostic_expired' USING ERRCODE='23000'; END IF;
 IF NEW.state IN('OBSERVED','FAILED') THEN
  -- The outcome must be the stored, signed gateway report. Nothing else can close a diagnostic as observed or failed.
  SELECT status_code INTO st FROM medicuria_operations.m36_gateway_reports r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id
   AND r.gateway_id=NEW.gateway_id AND r.diagnostic_id=NEW.diagnostic_id AND r.reported_by<>NEW.requested_by;
  IF st IS NULL OR (st='ERROR')<>(NEW.state='FAILED') THEN
   RAISE EXCEPTION 'm36_diagnostic_signed_result_required' USING ERRCODE='23000';
  END IF;
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER m36_diagnostic_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m36_gateway_diagnostics
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_diagnostic_guard();

-- 4. FORCE RLS on cell+facility; no DELETE, and UPDATE only on the lifecycle columns.
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['m36_gateway_keys','m36_gateway_diagnostics']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY m36_cell_facility ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE(decision,decided_by,decided_at) ON medicuria_operations.m36_gateway_keys TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE(state,picked_up_by,picked_up_at,closed_at) ON medicuria_operations.m36_gateway_diagnostics TO medicuria_operations_runtime;
COMMIT;
