-- MEDICURIA V030 (M23 only, additive): safety recall / out-of-service holds on biomedical assets.
-- A hold is a typed pointer to an external notice, never an attestation. It blocks ACTIVATE / RETURN_TO_SERVICE until a different person releases it.
BEGIN;
CREATE TABLE medicuria_operations.pm_safety_holds(
 hold_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 asset_ref uuid NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN('SAFETY_RECALL','OUT_OF_SERVICE_HOLD')),
 reason_code varchar(32) NOT NULL CHECK(reason_code IN('MANUFACTURER_RECALL','REGULATOR_NOTICE','INTERNAL_SAFETY_CONCERN','FAILED_SAFETY_TEST','SUSPECTED_FAULT')),
 notice_ref varchar(160) NOT NULL CHECK(notice_ref<>''),
 placed_by uuid NOT NULL,
 placed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 released_by uuid,
 released_at timestamptz,
 release_ref varchar(160),
 FOREIGN KEY(cell_id,facility_id,asset_ref) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 CHECK((released_at IS NULL AND released_by IS NULL AND release_ref IS NULL) OR (released_at IS NOT NULL AND released_by IS NOT NULL AND release_ref IS NOT NULL AND released_by<>placed_by AND release_ref<>''))
);
CREATE UNIQUE INDEX pm_safety_holds_one_active ON medicuria_operations.pm_safety_holds(cell_id,facility_id,asset_ref,kind,notice_ref) WHERE released_at IS NULL;
CREATE INDEX pm_safety_holds_asset ON medicuria_operations.pm_safety_holds(cell_id,facility_id,asset_ref,placed_at DESC);
CREATE FUNCTION medicuria_operations.m23_hold_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm23_hold_immutable' USING ERRCODE='23000'; END IF;
 IF OLD.released_at IS NOT NULL THEN RAISE EXCEPTION 'm23_hold_already_released' USING ERRCODE='23000'; END IF;
 IF NEW.hold_id<>OLD.hold_id OR NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id OR NEW.asset_ref<>OLD.asset_ref OR NEW.kind<>OLD.kind
    OR NEW.reason_code<>OLD.reason_code OR NEW.notice_ref<>OLD.notice_ref OR NEW.placed_by<>OLD.placed_by OR NEW.placed_at<>OLD.placed_at THEN
  RAISE EXCEPTION 'm23_hold_immutable' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER pm_safety_holds_guard BEFORE UPDATE OR DELETE ON medicuria_operations.pm_safety_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m23_hold_guard();
ALTER TABLE medicuria_operations.pm_safety_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.pm_safety_holds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.pm_safety_holds FROM PUBLIC;
CREATE POLICY m23_scoped ON medicuria_operations.pm_safety_holds FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.pm_safety_holds TO medicuria_operations_runtime;
GRANT UPDATE(released_by,released_at,release_ref) ON medicuria_operations.pm_safety_holds TO medicuria_operations_runtime;
COMMIT;
