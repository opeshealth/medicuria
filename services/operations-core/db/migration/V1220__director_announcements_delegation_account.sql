-- MEDICURIA V1220 (operations, additive): the director's announcements, acting-director delegation and own account (drawing 12-director).
--  * announcements to staff, each with an audience code from the M19 setting director_announcement_audiences;
--  * acting director: a named person, dated and limited; nobody names themselves; ended early by a new state, never deleted;
--  * director's account: money advanced to or by the director. Entries are only ever added: a correction is a new, complete entry that
--    points to the entry it replaces (each entry is replaced at most once; the list marks the replaced one). When the M19 setting director_account_second_person is 1 (default 0, off) an entry waits for a
--    confirmation by a different person; the setting in force is stamped on the entry and the database checks the confirmer.
-- Contract: contracts/openapi/medicuria-director-governance-v1.yaml. Service: org.medicuria.operations.DirectorGovernance.
-- Every change writes gov_audit_events and gov_outbox (V610) in the same transaction. FORCE row-level security per cell and facility.
BEGIN;

CREATE TABLE medicuria_operations.gov_announcements(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, announcement_id uuid NOT NULL,
 title varchar(200) NOT NULL CHECK(length(btrim(title))>=3),
 body varchar(4000) NOT NULL CHECK(length(btrim(body))>=3),
 audience varchar(40) NOT NULL CHECK(audience ~ '^[A-Z0-9_]{2,40}$'),
 sent_by uuid NOT NULL, sent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,announcement_id)
);
CREATE INDEX gov_announcements_sent ON medicuria_operations.gov_announcements(cell_id,facility_id,sent_at);

CREATE TABLE medicuria_operations.gov_delegations(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, delegation_id uuid NOT NULL,
 delegate_id uuid NOT NULL, starts_on date NOT NULL, ends_on date NOT NULL,
 reason varchar(500),
 state varchar(8) NOT NULL DEFAULT 'ACTIVE' CHECK(state IN('ACTIVE','ENDED')),
 ended_by uuid, ended_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,delegation_id),
 CONSTRAINT gov_delegation_not_self CHECK(delegate_id<>created_by),
 CONSTRAINT gov_delegation_period CHECK(ends_on>=starts_on AND ends_on<=starts_on+366),
 CONSTRAINT gov_delegation_ended CHECK(state<>'ENDED' OR ended_by IS NOT NULL)
);

CREATE TABLE medicuria_operations.gov_account_entries(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, entry_id uuid NOT NULL,
 entry_on date NOT NULL,
 kind varchar(13) NOT NULL CHECK(kind IN('ADVANCE','REPAYMENT','EXPENSE','REIMBURSEMENT')),
 amount_minor bigint NOT NULL, currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 note varchar(500) NOT NULL CHECK(length(btrim(note))>=3),
 corrects_entry_id uuid,
 second_person_required boolean NOT NULL,
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,entry_id),
 UNIQUE(cell_id,facility_id,corrects_entry_id),
 FOREIGN KEY(cell_id,facility_id,corrects_entry_id) REFERENCES medicuria_operations.gov_account_entries(cell_id,facility_id,entry_id),
 CONSTRAINT gov_account_amount CHECK(amount_minor>0),
 CONSTRAINT gov_account_not_itself CHECK(corrects_entry_id IS NULL OR corrects_entry_id<>entry_id)
);
CREATE INDEX gov_account_entries_on ON medicuria_operations.gov_account_entries(cell_id,facility_id,entry_on);

CREATE TABLE medicuria_operations.gov_account_confirmations(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, entry_id uuid NOT NULL,
 confirmed_by uuid NOT NULL, confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,entry_id),
 FOREIGN KEY(cell_id,facility_id,entry_id) REFERENCES medicuria_operations.gov_account_entries(cell_id,facility_id,entry_id)
);

-- A confirmation is by a different person than the one who recorded the entry, and only for an entry that waits for one.
CREATE FUNCTION medicuria_operations.gov_account_confirm_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.gov_account_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id
   AND e.entry_id=NEW.entry_id AND e.second_person_required AND e.recorded_by<>NEW.confirmed_by) THEN
  RAISE EXCEPTION 'gov_account_confirm_refused' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.gov_account_confirm_guard() FROM PUBLIC;
CREATE TRIGGER gov_account_confirm_guard BEFORE INSERT ON medicuria_operations.gov_account_confirmations FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_account_confirm_guard();

-- Announcements, account entries and confirmations are only ever added; a delegation is never deleted and changes one version at a time.
CREATE TRIGGER gov_announcements_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.gov_announcements FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE TRIGGER gov_account_entries_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.gov_account_entries FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE TRIGGER gov_account_confirmations_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.gov_account_confirmations FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE TRIGGER gov_delegations_no_delete BEFORE DELETE ON medicuria_operations.gov_delegations FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE FUNCTION medicuria_operations.gov_delegation_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'gov_stale_version'; END IF;
 IF OLD.state='ENDED' THEN RAISE EXCEPTION 'gov_delegation_ended'; END IF;
 IF (NEW.delegate_id,NEW.starts_on,NEW.ends_on,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.delegate_id,OLD.starts_on,OLD.ends_on,OLD.created_by,OLD.created_at) THEN RAISE EXCEPTION 'gov_immutable'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.gov_delegation_guard() FROM PUBLIC;
CREATE TRIGGER gov_delegations_guard BEFORE UPDATE ON medicuria_operations.gov_delegations FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_delegation_guard();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['gov_announcements','gov_delegations','gov_account_entries','gov_account_confirmations'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON medicuria_operations.gov_announcements,medicuria_operations.gov_account_entries,medicuria_operations.gov_account_confirmations TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.gov_delegations TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
