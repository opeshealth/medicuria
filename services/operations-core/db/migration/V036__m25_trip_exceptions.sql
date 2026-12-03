-- MEDICURIA V036 (M25 only, additive): trip exceptions (delay / vehicle issue / cancellation request / escalation) and their independent resolution.
-- Raised by the assigned driver or a dispatcher; resolved by a DIFFERENT actor (maker-checker enforced by the database too). Both tables are append-only
-- for the runtime role (SELECT, INSERT only). item_version pins the exception to the trip aggregate version it was raised against, so a later transition
-- (RESUME after an escalation, CANCEL after dispatch) can only consume an exception that was raised and resolved for that exact episode.
-- No patient identifier or clinical content is stored: detail is an operational description only.
BEGIN;
CREATE TABLE medicuria_operations.transport_exceptions(
 exception_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, trip_ref uuid NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN('DELAY','VEHICLE_ISSUE','CANCELLATION_REQUEST','ESCALATION','OTHER')),
 delay_minutes integer CHECK(delay_minutes IS NULL OR (delay_minutes BETWEEN 1 AND 1440)),
 detail varchar(300) NOT NULL CHECK(char_length(btrim(detail))>=5),
 idempotency_key varchar(80) NOT NULL CHECK(idempotency_key ~ '^[A-Za-z0-9._:-]{8,80}$'),
 item_version bigint NOT NULL CHECK(item_version>=1),
 raised_by uuid NOT NULL,
 raised_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(kind='DELAY' OR delay_minutes IS NULL),
 FOREIGN KEY(cell_id,facility_id,trip_ref) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,exception_id),
 UNIQUE(cell_id,facility_id,trip_ref,idempotency_key)
);
CREATE INDEX transport_exceptions_trip ON medicuria_operations.transport_exceptions(cell_id,facility_id,trip_ref,raised_at,exception_id);
CREATE TABLE medicuria_operations.transport_exception_resolutions(
 exception_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 outcome varchar(12) NOT NULL CHECK(outcome IN('RESOLVED','DISMISSED')),
 note varchar(300) NOT NULL CHECK(char_length(btrim(note))>=5),
 resolved_by uuid NOT NULL,
 resolved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,exception_id) REFERENCES medicuria_operations.transport_exceptions(cell_id,facility_id,exception_id)
);
CREATE FUNCTION medicuria_operations.m25_exception_resolver_independent() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.transport_exceptions e WHERE e.exception_id=NEW.exception_id AND e.raised_by=NEW.resolved_by) THEN
  RAISE EXCEPTION 'an exception must be resolved by a different actor than the one who raised it' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m25_exception_resolver_independent BEFORE INSERT ON medicuria_operations.transport_exception_resolutions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m25_exception_resolver_independent();
CREATE FUNCTION medicuria_operations.m25_exception_append_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'trip exceptions and resolutions are append-only' USING ERRCODE='23514'; END $f$;
CREATE TRIGGER m25_exception_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.transport_exceptions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m25_exception_append_only();
CREATE TRIGGER m25_exception_resolution_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.transport_exception_resolutions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m25_exception_append_only();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['transport_exceptions','transport_exception_resolutions'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY m25_scoped ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',rel);
 END LOOP;
END $rls$;
REVOKE ALL ON FUNCTION medicuria_operations.m25_exception_resolver_independent() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m25_exception_append_only() FROM PUBLIC;
COMMIT;
