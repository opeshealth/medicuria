-- MEDICURIA V1421 (M29, additive): a change of the hospital profile (name, address, seal, currency ...) can wait for a second person.
--  * Two settings. profile_second_person (ships 0): 1 = every change waits until another person approves it. profile_director_change (ships 1):
--    what a person who approves the hospital configuration but does not administer it (the director) may do with the profile:
--    0 = nothing, 1 = propose a change that an administrator or another approver decides, 2 = save it as the administrator does.
--  * facility_profile_proposals keeps each proposed change, one waiting at a time, and how it ended: approved, refused with a reason, or taken back by
--    its author. A decided change is never altered and nothing is deleted.
--  * The rule in force is stamped on each saved version (second_person_required), always from the setting and never from what the writer sent. The
--    database refuses a version without its approved change while the stamp says so, and refuses an approval by the person who proposed it.
--  * facility_profile_audit also records proposed, approved, refused and taken back, written by trigger in the same transaction; the audit relay
--    already reads this table.
-- The earlier service keeps working: its versions carry no proposal and are accepted while profile_second_person is 0. Stored rows are not changed.
-- Needs V195 and V1326 (hospital_setting).
BEGIN;
CREATE TABLE medicuria_operations.facility_profile_proposals(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 proposal_id uuid NOT NULL,
 base_version bigint NOT NULL CHECK(base_version>=0),
 proposed_values jsonb NOT NULL CHECK(jsonb_typeof(proposed_values)='object'),
 changed_fields text[] NOT NULL CHECK(cardinality(changed_fields)>=1),
 reason varchar(200) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 3 AND 200),
 command_id uuid NOT NULL,
 request_digest char(64) NOT NULL CHECK(request_digest ~ '^[0-9a-f]{64}$'),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state varchar(12) NOT NULL DEFAULT 'WAITING' CHECK(state IN('WAITING','APPROVED','REFUSED','WITHDRAWN')),
 decided_by uuid, decided_at timestamptz, decision_command uuid,
 decision_note varchar(200) CHECK(decision_note IS NULL OR char_length(btrim(decision_note))>=3),
 PRIMARY KEY(cell_id,facility_id,proposal_id),
 UNIQUE(cell_id,facility_id,proposed_by,command_id),
 CONSTRAINT facility_profile_proposal_decided CHECK((state='WAITING')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL) AND (decided_by IS NULL)=(decision_command IS NULL)),
 -- Nobody decides their own change; only its author takes it back.
 CONSTRAINT facility_profile_proposal_second_person CHECK(state='WAITING' OR (state='WITHDRAWN')=(decided_by=proposed_by)),
 CONSTRAINT facility_profile_proposal_refusal_reason CHECK(state<>'REFUSED' OR decision_note IS NOT NULL)
);
-- One change waits at a time, so two people never approve texts that undo each other.
CREATE UNIQUE INDEX facility_profile_proposal_one_waiting ON medicuria_operations.facility_profile_proposals(cell_id,facility_id) WHERE state='WAITING';
CREATE INDEX facility_profile_proposal_latest ON medicuria_operations.facility_profile_proposals(cell_id,facility_id,proposed_at DESC);

CREATE FUNCTION medicuria_operations.m29_profile_proposal_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decision text[]:=ARRAY['state','decided_by','decided_at','decision_command','decision_note'];
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'WAITING' THEN RAISE EXCEPTION 'facility_profile_proposal_starts_waiting' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' OR OLD.state<>'WAITING' OR NEW.state='WAITING' OR (to_jsonb(NEW)-decision) IS DISTINCT FROM (to_jsonb(OLD)-decision) THEN
  RAISE EXCEPTION 'facility_profile_history_immutable' USING ERRCODE='23000'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m29_profile_proposal_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.facility_profile_proposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_profile_proposal_guard();

-- Audit: the same table as the saved versions. A proposal has no version of its own, so the version may be empty there.
ALTER TABLE medicuria_operations.facility_profile_audit
 ADD COLUMN proposal_id uuid,
 ALTER COLUMN version DROP NOT NULL,
 DROP CONSTRAINT facility_profile_audit_event_check,
 ADD CONSTRAINT facility_profile_audit_event_check CHECK(event IN('FACILITY_PROFILE_CHANGED','FACILITY_PROFILE_CHANGE_PROPOSED','FACILITY_PROFILE_CHANGE_APPROVED',
  'FACILITY_PROFILE_CHANGE_REFUSED','FACILITY_PROFILE_CHANGE_WITHDRAWN')),
 ADD CONSTRAINT facility_profile_audit_subject CHECK((event='FACILITY_PROFILE_CHANGED' AND version IS NOT NULL) OR (event<>'FACILITY_PROFILE_CHANGED' AND proposal_id IS NOT NULL)),
 ADD CONSTRAINT facility_profile_audit_proposal FOREIGN KEY(cell_id,facility_id,proposal_id) REFERENCES medicuria_operations.facility_profile_proposals(cell_id,facility_id,proposal_id);
CREATE INDEX facility_profile_audit_proposal ON medicuria_operations.facility_profile_audit(cell_id,facility_id,proposal_id) WHERE proposal_id IS NOT NULL;
CREATE FUNCTION medicuria_operations.m29_profile_proposal_audited() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 INSERT INTO medicuria_operations.facility_profile_audit(audit_id,cell_id,facility_id,proposal_id,event,changed_fields,content_digest,reason,command_id,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,NEW.proposal_id,
  'FACILITY_PROFILE_CHANGE_'||CASE NEW.state WHEN 'WAITING' THEN 'PROPOSED' ELSE NEW.state END,NEW.changed_fields,NEW.request_digest,
  CASE WHEN NEW.state='WAITING' THEN NEW.reason ELSE COALESCE(NEW.decision_note,NEW.reason) END,
  COALESCE(NEW.decision_command,NEW.command_id),COALESCE(NEW.decided_by,NEW.proposed_by));
 RETURN NEW;
END $f$;
CREATE TRIGGER m29_profile_proposal_audited AFTER INSERT OR UPDATE ON medicuria_operations.facility_profile_proposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_profile_proposal_audited();

-- Saved versions: who approved, from which change, and the rule in force at that moment. changed_by stays the person who asked for the change.
ALTER TABLE medicuria_operations.facility_profile_versions
 ADD COLUMN second_person_required boolean NOT NULL DEFAULT false,
 ADD COLUMN proposal_id uuid,
 ADD COLUMN approved_by uuid,
 ADD CONSTRAINT facility_profile_version_proposal FOREIGN KEY(cell_id,facility_id,proposal_id) REFERENCES medicuria_operations.facility_profile_proposals(cell_id,facility_id,proposal_id),
 ADD CONSTRAINT facility_profile_version_once UNIQUE(cell_id,facility_id,proposal_id),
 ADD CONSTRAINT facility_profile_version_approval CHECK((proposal_id IS NULL)=(approved_by IS NULL) AND (approved_by IS NULL OR approved_by<>changed_by) AND (approved_by IS NOT NULL OR NOT second_person_required));
CREATE FUNCTION medicuria_operations.m29_profile_second_person() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.second_person_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29','profile_second_person',0)=1;
 IF NEW.proposal_id IS NULL THEN
  IF NEW.second_person_required THEN RAISE EXCEPTION 'facility_profile_second_person_missing' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 -- The version is exactly the approved change: same author, same content, made on the version that was in force, approved by the person named.
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.facility_profile_proposals p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.proposal_id=NEW.proposal_id
   AND p.state='APPROVED' AND p.decided_by=NEW.approved_by AND p.proposed_by=NEW.changed_by AND p.request_digest=NEW.request_digest AND p.base_version=NEW.version-1) THEN
  RAISE EXCEPTION 'facility_profile_second_person_missing' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m29_profile_second_person BEFORE INSERT ON medicuria_operations.facility_profile_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_profile_second_person();

REVOKE ALL ON FUNCTION medicuria_operations.m29_profile_proposal_guard(),medicuria_operations.m29_profile_proposal_audited(),medicuria_operations.m29_profile_second_person() FROM PUBLIC;
ALTER TABLE medicuria_operations.facility_profile_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.facility_profile_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.facility_profile_proposals FROM PUBLIC;
CREATE POLICY operations_scoped_m29 ON medicuria_operations.facility_profile_proposals FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE(state,decided_by,decided_at,decision_command,decision_note) ON medicuria_operations.facility_profile_proposals TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
