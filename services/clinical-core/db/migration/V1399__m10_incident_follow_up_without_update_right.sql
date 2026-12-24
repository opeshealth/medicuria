-- MEDICURIA V1399 - incident follow-up (V1120): the guard no longer locks the report row. Same rules, no data changed, no grant or policy (authority-free).
-- Why: SELECT ... FOR SHARE needs the UPDATE right on incident_reports. The runtime role never has it, because a report is written once (V514), so
-- PostgreSQL refused every "Assign" and every "Close after review".
-- Still safe with two people at once:
--  * the reporter needs no lock: the V514 guard refuses every change of a report, so what is read here cannot move;
--  * follow-ups of one incident wait for each other on an advisory lock held to the end of the transaction. The service takes the same key first, so
--    it is the same lock and not a second one. The next statement then sees what the first person committed: CLOSE, or a newer revision;
--  * whatever happens, UNIQUE (tenant, facility, incident, revision) of V1120 admits one event per revision.
BEGIN;
CREATE OR REPLACE FUNCTION incident_follow_up_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE last_rev bigint; closed boolean; reporter uuid;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'incident follow-up is append-only' USING ERRCODE = '23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('incident:' || NEW.tenant_id::text || ':' || NEW.facility_id::text || ':' || NEW.incident_id::text, 0));
 SELECT reported_by INTO reporter FROM incident_reports
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND incident_id = NEW.incident_id;
 SELECT COALESCE(max(revision), 1), COALESCE(bool_or(kind = 'CLOSE'), false) INTO last_rev, closed FROM incident_follow_up_events
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND incident_id = NEW.incident_id;
 IF closed THEN RAISE EXCEPTION 'incident is closed' USING ERRCODE = '23514'; END IF;
 IF NEW.revision <> last_rev + 1 THEN RAISE EXCEPTION 'incident revision is stale' USING ERRCODE = '40001'; END IF;
 IF NEW.kind = 'CLOSE' AND NEW.recorded_by = reporter THEN
  RAISE EXCEPTION 'nobody closes an incident they reported' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION incident_follow_up_guard() FROM PUBLIC;
COMMIT;
