-- Programme registers of the drawn health-programme pages (part A): check-in coverage exceptions, fever screening, community events and visits,
-- investigations, contacts, district feedback, benefit estimates and covered services used. One table per register, FORCE row level security,
-- transitions checked by protect_status, and a second-person step can only be taken by another person unless single_person_allowed was stamped
-- from the facility setting register_single_person_verify when the row was made. Every step is kept in programme_register_steps (append only).
BEGIN;
CREATE TABLE medicuria_programmes.uhc_checkin_exceptions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('OPEN','DONE')),
 patient_ref uuid NOT NULL, problem varchar(500) NOT NULL,
 decision varchar(16) NOT NULL CHECK(decision IN('PAY_THEN_CLAIM','WAIVER_ASKED','EMERGENCY_FIRST')),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX uhc_checkin_exceptions_list ON medicuria_programmes.uhc_checkin_exceptions(cell_id,facility_id,created_at DESC);
CREATE TRIGGER uhc_checkin_exceptions_row BEFORE UPDATE OR DELETE ON medicuria_programmes.uhc_checkin_exceptions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER uhc_checkin_exceptions_status BEFORE UPDATE ON medicuria_programmes.uhc_checkin_exceptions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('OPEN>DONE');

CREATE TABLE medicuria_programmes.sur_fever_screens(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('NEW','DONE')),
 patient_ref uuid NOT NULL, temperature_tenths int NOT NULL CHECK(temperature_tenths BETWEEN 300 AND 450),
 fever_days int NOT NULL CHECK(fever_days BETWEEN 0 AND 60), danger_signs varchar(500), risk varchar(4) NOT NULL CHECK(risk IN('LOW','HIGH')),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX sur_fever_screens_list ON medicuria_programmes.sur_fever_screens(cell_id,facility_id,created_at DESC);
CREATE TRIGGER sur_fever_screens_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_fever_screens FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER sur_fever_screens_status BEFORE UPDATE ON medicuria_programmes.sur_fever_screens FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.sur_community_events(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('NEW','PENDING','OK')),
 area varchar(120) NOT NULL, event_text varchar(1000) NOT NULL,
 people_affected int NOT NULL CHECK(people_affected BETWEEN 0 AND 1000000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX sur_community_events_list ON medicuria_programmes.sur_community_events(cell_id,facility_id,created_at DESC);
CREATE TRIGGER sur_community_events_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_community_events FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER sur_community_events_status BEFORE UPDATE ON medicuria_programmes.sur_community_events FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>OK','PENDING>NEW');

CREATE TABLE medicuria_programmes.sur_community_visits(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('NEW','DONE')),
 area varchar(120) NOT NULL, visit_date date NOT NULL, findings varchar(1000) NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX sur_community_visits_list ON medicuria_programmes.sur_community_visits(cell_id,facility_id,created_at DESC);
CREATE TRIGGER sur_community_visits_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_community_visits FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER sur_community_visits_status BEFORE UPDATE ON medicuria_programmes.sur_community_visits FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.sur_investigations(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('NEW','PROGRESS','DONE')),
 subject_ref varchar(120) NOT NULL, investigator varchar(160) NOT NULL,
 due_date date NOT NULL, findings varchar(1000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX sur_investigations_list ON medicuria_programmes.sur_investigations(cell_id,facility_id,created_at DESC);
CREATE TRIGGER sur_investigations_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_investigations FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER sur_investigations_status BEFORE UPDATE ON medicuria_programmes.sur_investigations FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PROGRESS','PROGRESS>DONE');

CREATE TABLE medicuria_programmes.sur_contacts(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('OPEN','ALERT','CLOSED')),
 case_ref varchar(120) NOT NULL, contact_name varchar(160) NOT NULL, relationship varchar(80) NOT NULL,
 last_exposure date NOT NULL, follow_until date NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed),
 CHECK(follow_until>=last_exposure));
CREATE INDEX sur_contacts_list ON medicuria_programmes.sur_contacts(cell_id,facility_id,created_at DESC);
CREATE TRIGGER sur_contacts_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_contacts FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER sur_contacts_status BEFORE UPDATE ON medicuria_programmes.sur_contacts FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('OPEN>ALERT','OPEN>CLOSED','ALERT>CLOSED');

CREATE TABLE medicuria_programmes.sur_district_feedback(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('OPEN','PROGRESS','CLOSED')),
 from_name varchar(160) NOT NULL, comment_text varchar(1000) NOT NULL,
 corrective_action varchar(1000), due_date date NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX sur_district_feedback_list ON medicuria_programmes.sur_district_feedback(cell_id,facility_id,created_at DESC);
CREATE TRIGGER sur_district_feedback_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_district_feedback FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER sur_district_feedback_status BEFORE UPDATE ON medicuria_programmes.sur_district_feedback FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('OPEN>PROGRESS','PROGRESS>CLOSED');

CREATE TABLE medicuria_programmes.uhc_benefit_estimates(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('NEW','DONE','REJECTED')),
 patient_ref uuid NOT NULL, service_codes text NOT NULL, lines jsonb NOT NULL,
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), total_minor bigint NOT NULL CHECK(total_minor>=0), scheme_minor bigint NOT NULL CHECK(scheme_minor>=0),
 patient_minor bigint NOT NULL CHECK(patient_minor>=0), scheme_percent int NOT NULL CHECK(scheme_percent BETWEEN 0 AND 100), explained boolean NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed),
 CHECK(total_minor=scheme_minor+patient_minor));
CREATE INDEX uhc_benefit_estimates_list ON medicuria_programmes.uhc_benefit_estimates(cell_id,facility_id,created_at DESC);
CREATE TRIGGER uhc_benefit_estimates_row BEFORE UPDATE OR DELETE ON medicuria_programmes.uhc_benefit_estimates FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER uhc_benefit_estimates_status BEFORE UPDATE ON medicuria_programmes.uhc_benefit_estimates FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE','NEW>REJECTED');

CREATE TABLE medicuria_programmes.uhc_service_consumption(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('NEW','DONE','REJECTED')),
 patient_ref uuid NOT NULL, service_code varchar(120) NOT NULL, tariff_id uuid NOT NULL,
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), amount_minor bigint NOT NULL CHECK(amount_minor>=0), reservation_ref varchar(120),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX uhc_service_consumption_list ON medicuria_programmes.uhc_service_consumption(cell_id,facility_id,created_at DESC);
CREATE TRIGGER uhc_service_consumption_row BEFORE UPDATE OR DELETE ON medicuria_programmes.uhc_service_consumption FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER uhc_service_consumption_status BEFORE UPDATE ON medicuria_programmes.uhc_service_consumption FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE','DONE>REJECTED');

CREATE TABLE medicuria_programmes.programme_register_steps(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, register varchar(12) NOT NULL, record_id uuid NOT NULL,
 step varchar(8) NOT NULL, from_status varchar(10), to_status varchar(10) NOT NULL, reason varchar(300), actor_id uuid NOT NULL, command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX programme_register_steps_record ON medicuria_programmes.programme_register_steps(cell_id,facility_id,record_id,recorded_at);
CREATE TRIGGER programme_register_steps_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.programme_register_steps FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();

DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['uhc_checkin_exceptions','sur_fever_screens','sur_community_events','sur_community_visits','sur_investigations','sur_contacts','sur_district_feedback','uhc_benefit_estimates','uhc_service_consumption','programme_register_steps'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $protect$;
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.uhc_checkin_exceptions,medicuria_programmes.sur_fever_screens,medicuria_programmes.sur_community_events,medicuria_programmes.sur_community_visits,medicuria_programmes.sur_investigations,medicuria_programmes.sur_contacts,medicuria_programmes.sur_district_feedback,medicuria_programmes.uhc_benefit_estimates,medicuria_programmes.uhc_service_consumption TO medicuria_programmes_runtime;
GRANT SELECT,INSERT ON medicuria_programmes.programme_register_steps TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
