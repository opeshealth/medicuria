-- Programme registers behind the remaining drawn create forms of drawing 19 (parity 2026-12-19, owner decision: "build them as programme
-- registers, the way part A was done; the page reads the register"). One table per form with the drawn fields, FORCE row level security, the drawn
-- transitions only (protect_status), a second-person step by another person unless single_person_allowed was stamped from
-- register_single_person_verify, every step kept in programme_register_steps. Coded values the drawing lacks are never typed: option codes come from
-- the drawn options. Amounts are in the facility's default currency (facility setting), whole units as drawn. Generated from spec.generated.ts.
BEGIN;
CREATE TABLE medicuria_programmes.prog_reg_mtest(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','PENDING')),
 patient_ref uuid NOT NULL, test varchar(40) NOT NULL CHECK(test IN('RAPID_TEST','MICROSCOPY')), result varchar(40) NOT NULL CHECK(result IN('AWAITED','POSITIVE','NEGATIVE','INVALID')),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_mtest_list ON medicuria_programmes.prog_reg_mtest(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_mtest_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_mtest FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_mtest_status BEFORE UPDATE ON medicuria_programmes.prog_reg_mtest FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>DONE');

CREATE TABLE medicuria_programmes.prog_reg_mcase(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('CLOSED','OPEN')),
 patient_ref uuid NOT NULL, episode_start date NOT NULL, confirmed_by varchar(160) NOT NULL, species varchar(160), severity varchar(40) NOT NULL CHECK(severity IN('UNCOMPLICATED','SEVERE')),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_mcase_list ON medicuria_programmes.prog_reg_mcase(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_mcase_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_mcase FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_mcase_status BEFORE UPDATE ON medicuria_programmes.prog_reg_mcase FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('OPEN>CLOSED');

CREATE TABLE medicuria_programmes.prog_reg_classify(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('NEW','OK','PENDING')),
 case_value varchar(160) NOT NULL, classification varchar(40) NOT NULL CHECK(classification IN('SUSPECTED','CONFIRMED','RULED_OUT')), reason varchar(1000) NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_classify_list ON medicuria_programmes.prog_reg_classify(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_classify_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_classify FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_classify_status BEFORE UPDATE ON medicuria_programmes.prog_reg_classify FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>NEW','PENDING>OK');

CREATE TABLE medicuria_programmes.prog_reg_plan(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW')),
 case_value varchar(160) NOT NULL, weight_kg bigint NOT NULL CHECK(weight_kg BETWEEN 0 AND 1000000000), medicine_and_dose varchar(1000) NOT NULL, follow_up date NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_plan_list ON medicuria_programmes.prog_reg_plan(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_plan_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_plan FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_plan_status BEFORE UPDATE ON medicuria_programmes.prog_reg_plan FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.prog_reg_severe(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW')),
 case_value varchar(160) NOT NULL, danger_signs varchar(1000) NOT NULL, admit_or_transfer varchar(40) NOT NULL CHECK(admit_or_transfer IN('ADMIT','TRANSFER')), destination varchar(160) NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_severe_list ON medicuria_programmes.prog_reg_severe(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_severe_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_severe FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_severe_status BEFORE UPDATE ON medicuria_programmes.prog_reg_severe FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.prog_reg_outcome(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW')),
 case_value varchar(160) NOT NULL, outcome varchar(40) NOT NULL CHECK(outcome IN('CURED','REFERRED','LOST','DIED')), date date NOT NULL, note varchar(1000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_outcome_list ON medicuria_programmes.prog_reg_outcome(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_outcome_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_outcome FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_outcome_status BEFORE UPDATE ON medicuria_programmes.prog_reg_outcome FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.prog_reg_pregnancy(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW')),
 patient_ref uuid NOT NULL, dose_number bigint NOT NULL CHECK(dose_number BETWEEN 0 AND 1000000000), weeks_of_pregnancy bigint NOT NULL CHECK(weeks_of_pregnancy BETWEEN 0 AND 1000000000), net_given varchar(40) NOT NULL CHECK(net_given IN('YES','NO')),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_pregnancy_list ON medicuria_programmes.prog_reg_pregnancy(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_pregnancy_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_pregnancy FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_pregnancy_status BEFORE UPDATE ON medicuria_programmes.prog_reg_pregnancy FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.prog_reg_vaccine(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW')),
 patient_ref uuid NOT NULL, dose bigint NOT NULL CHECK(dose BETWEEN 0 AND 1000000000), lot varchar(160) NOT NULL, date date NOT NULL, next_dose date, reaction varchar(1000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_vaccine_list ON medicuria_programmes.prog_reg_vaccine(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_vaccine_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_vaccine FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_vaccine_status BEFORE UPDATE ON medicuria_programmes.prog_reg_vaccine FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.prog_reg_delivery(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','PENDING')),
 area varchar(160) NOT NULL, intervention varchar(160) NOT NULL, planned bigint NOT NULL CHECK(planned BETWEEN 0 AND 1000000000), reached bigint CHECK(reached BETWEEN 0 AND 1000000000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_delivery_list ON medicuria_programmes.prog_reg_delivery(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_delivery_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_delivery FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_delivery_status BEFORE UPDATE ON medicuria_programmes.prog_reg_delivery FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>DONE');

CREATE TABLE medicuria_programmes.prog_reg_mreport(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','PENDING','SENT')),
 month varchar(160) NOT NULL, suspected bigint NOT NULL CHECK(suspected BETWEEN 0 AND 1000000000), tested bigint NOT NULL CHECK(tested BETWEEN 0 AND 1000000000), confirmed bigint NOT NULL CHECK(confirmed BETWEEN 0 AND 1000000000), deaths bigint NOT NULL CHECK(deaths BETWEEN 0 AND 1000000000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_mreport_list ON medicuria_programmes.prog_reg_mreport(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_mreport_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_mreport FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_mreport_status BEFORE UPDATE ON medicuria_programmes.prog_reg_mreport FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>SENT','SENT>DONE','SENT>NEW');

CREATE TABLE medicuria_programmes.prog_reg_signals(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','REJECTED')),
 source varchar(40) NOT NULL CHECK(source IN('AUTOMATIC','MANUAL')), signal varchar(160) NOT NULL, patient_ref uuid, when_value date NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_signals_list ON medicuria_programmes.prog_reg_signals(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_signals_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_signals FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_signals_status BEFORE UPDATE ON medicuria_programmes.prog_reg_signals FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE','NEW>REJECTED');

CREATE TABLE medicuria_programmes.prog_reg_notify(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','PENDING','SENT')),
 disease varchar(160) NOT NULL, patient_ref uuid NOT NULL, onset date NOT NULL, classification varchar(40) NOT NULL CHECK(classification IN('SUSPECTED','CONFIRMED')), details varchar(1000) NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_notify_list ON medicuria_programmes.prog_reg_notify(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_notify_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_notify FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_notify_status BEFORE UPDATE ON medicuria_programmes.prog_reg_notify FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>SENT','SENT>DONE','SENT>NEW');

CREATE TABLE medicuria_programmes.prog_reg_caselist(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('CLOSED','OPEN')),
 disease varchar(160) NOT NULL, case_value varchar(160) NOT NULL, classification varchar(160) NOT NULL, correction varchar(1000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_caselist_list ON medicuria_programmes.prog_reg_caselist(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_caselist_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_caselist FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_caselist_status BEFORE UPDATE ON medicuria_programmes.prog_reg_caselist FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('OPEN>CLOSED');

CREATE TABLE medicuria_programmes.prog_reg_outcomes(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW')),
 case_value varchar(160) NOT NULL, outcome varchar(160) NOT NULL, referral_or_death_record varchar(160),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_outcomes_list ON medicuria_programmes.prog_reg_outcomes(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_outcomes_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_outcomes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_outcomes_status BEFORE UPDATE ON medicuria_programmes.prog_reg_outcomes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.prog_reg_idsr(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('ALERT','DONE','NEW','PENDING','SENT')),
 week varchar(160) NOT NULL, cases bigint NOT NULL CHECK(cases BETWEEN 0 AND 1000000000), deaths bigint NOT NULL CHECK(deaths BETWEEN 0 AND 1000000000), zero_report varchar(40) NOT NULL CHECK(zero_report IN('NO','YES')),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_idsr_list ON medicuria_programmes.prog_reg_idsr(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_idsr_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_idsr FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_idsr_status BEFORE UPDATE ON medicuria_programmes.prog_reg_idsr FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('ALERT>PENDING','NEW>PENDING','PENDING>SENT','SENT>DONE','SENT>NEW');

CREATE TABLE medicuria_programmes.prog_reg_lookup(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','REJECTED')),
 health_id varchar(160) NOT NULL, patient_ref uuid NOT NULL, coverage_found varchar(40) NOT NULL CHECK(coverage_found IN('YES','NO')),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_lookup_list ON medicuria_programmes.prog_reg_lookup(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_lookup_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_lookup FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_lookup_status BEFORE UPDATE ON medicuria_programmes.prog_reg_lookup FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE','NEW>REJECTED');

CREATE TABLE medicuria_programmes.prog_reg_check(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW')),
 patient_ref uuid NOT NULL, service varchar(160) NOT NULL, date date NOT NULL, result varchar(40) NOT NULL CHECK(result IN('COVERED','NOT_COVERED','UNKNOWN')),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_check_list ON medicuria_programmes.prog_reg_check(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_check_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_check FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_check_status BEFORE UPDATE ON medicuria_programmes.prog_reg_check FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>DONE');

CREATE TABLE medicuria_programmes.prog_reg_reserve(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('CLOSED','NEW','OK','REJECTED','SENT')),
 patient_ref uuid NOT NULL, entitlement varchar(160) NOT NULL, amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 1000000000), until date NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_reserve_list ON medicuria_programmes.prog_reg_reserve(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_reserve_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_reserve FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_reserve_status BEFORE UPDATE ON medicuria_programmes.prog_reg_reserve FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>SENT','OK>CLOSED','SENT>OK','SENT>REJECTED');

CREATE TABLE medicuria_programmes.prog_reg_support(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('OK','PENDING','REJECTED')),
 patient_ref uuid NOT NULL, kind varchar(40) NOT NULL CHECK(kind IN('WAIVER','SUBSIDY')), amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 1000000000), reason varchar(1000) NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_support_list ON medicuria_programmes.prog_reg_support(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_support_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_support FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_support_status BEFORE UPDATE ON medicuria_programmes.prog_reg_support FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PENDING>OK','PENDING>REJECTED');

CREATE TABLE medicuria_programmes.prog_reg_complaint(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('CLOSED','OPEN','PROGRESS')),
 patient_ref uuid NOT NULL, complaint varchar(1000) NOT NULL, answer_by date NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_complaint_list ON medicuria_programmes.prog_reg_complaint(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_complaint_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_complaint FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_complaint_status BEFORE UPDATE ON medicuria_programmes.prog_reg_complaint FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('OPEN>PROGRESS','PROGRESS>CLOSED');

CREATE TABLE medicuria_programmes.prog_reg_access(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','PENDING','SENT')),
 period varchar(160) NOT NULL, beneficiaries_served bigint NOT NULL CHECK(beneficiaries_served BETWEEN 0 AND 1000000000), refused bigint NOT NULL CHECK(refused BETWEEN 0 AND 1000000000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_access_list ON medicuria_programmes.prog_reg_access(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_access_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_access FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_access_status BEFORE UPDATE ON medicuria_programmes.prog_reg_access FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>SENT','SENT>DONE','SENT>NEW');

CREATE TABLE medicuria_programmes.prog_reg_remit(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','PENDING')),
 payer varchar(160) NOT NULL, received bigint NOT NULL CHECK(received BETWEEN 0 AND 1000000000), matched_invoice varchar(160) NOT NULL, difference bigint NOT NULL CHECK(difference BETWEEN 0 AND 1000000000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_remit_list ON medicuria_programmes.prog_reg_remit(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_remit_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_remit FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_remit_status BEFORE UPDATE ON medicuria_programmes.prog_reg_remit FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>DONE');

CREATE TABLE medicuria_programmes.prog_reg_credit(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','PENDING','REJECTED')),
 invoice varchar(160) NOT NULL, kind varchar(40) NOT NULL CHECK(kind IN('CREDIT_NOTE','REFUND','RECOVERY')), amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 1000000000), reason varchar(1000) NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_credit_list ON medicuria_programmes.prog_reg_credit(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_credit_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_credit FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_credit_status BEFORE UPDATE ON medicuria_programmes.prog_reg_credit FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PENDING>DONE','PENDING>REJECTED');

CREATE TABLE medicuria_programmes.prog_reg_claims2(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW')),
 patient_ref uuid NOT NULL, service varchar(160) NOT NULL, amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 1000000000), scheme_share bigint NOT NULL CHECK(scheme_share BETWEEN 0 AND 1000000000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_claims2_list ON medicuria_programmes.prog_reg_claims2(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_claims2_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_claims2 FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_claims2_status BEFORE UPDATE ON medicuria_programmes.prog_reg_claims2 FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DONE>NEW','NEW>DONE');

CREATE TABLE medicuria_programmes.prog_reg_tariffs(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('ACTIVE','OFF','PENDING','REJECTED')),
 service varchar(160) NOT NULL, tariff bigint NOT NULL CHECK(tariff BETWEEN 0 AND 1000000000), patient_share_pct bigint NOT NULL CHECK(patient_share_pct BETWEEN 0 AND 1000000000), from_value date NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_tariffs_list ON medicuria_programmes.prog_reg_tariffs(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_tariffs_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_tariffs FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_tariffs_status BEFORE UPDATE ON medicuria_programmes.prog_reg_tariffs FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('ACTIVE>OFF','PENDING>ACTIVE','PENDING>REJECTED');

CREATE TABLE medicuria_programmes.prog_reg_expend(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','NEW','PENDING','SENT')),
 month varchar(160) NOT NULL, income bigint NOT NULL CHECK(income BETWEEN 0 AND 1000000000), spending bigint NOT NULL CHECK(spending BETWEEN 0 AND 1000000000),
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_expend_list ON medicuria_programmes.prog_reg_expend(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_expend_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_expend FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_expend_status BEFORE UPDATE ON medicuria_programmes.prog_reg_expend FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>SENT','SENT>DONE','SENT>NEW');

CREATE TABLE medicuria_programmes.prog_reg_maps(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('ACTIVE','PENDING')),
 local_item varchar(160) NOT NULL, national_code varchar(160) NOT NULL, version_f2 varchar(160) NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_maps_list ON medicuria_programmes.prog_reg_maps(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_maps_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_maps FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_maps_status BEFORE UPDATE ON medicuria_programmes.prog_reg_maps FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('ACTIVE>PENDING','PENDING>ACTIVE');

CREATE TABLE medicuria_programmes.prog_reg_linkage(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('DONE','PENDING','REJECTED')),
 record_a varchar(160) NOT NULL, record_b varchar(160) NOT NULL, matching_facts varchar(1000) NOT NULL,
 single_person_allowed boolean NOT NULL, created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, last_step varchar(8), last_reason varchar(300), last_by uuid, last_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed));
CREATE INDEX prog_reg_linkage_list ON medicuria_programmes.prog_reg_linkage(cell_id,facility_id,created_at DESC);
CREATE TRIGGER prog_reg_linkage_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_linkage FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');
CREATE TRIGGER prog_reg_linkage_status BEFORE UPDATE ON medicuria_programmes.prog_reg_linkage FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PENDING>DONE','PENDING>REJECTED');

DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['prog_reg_mtest','prog_reg_mcase','prog_reg_classify','prog_reg_plan','prog_reg_severe','prog_reg_outcome','prog_reg_pregnancy','prog_reg_vaccine','prog_reg_delivery','prog_reg_mreport','prog_reg_signals','prog_reg_notify','prog_reg_caselist','prog_reg_outcomes','prog_reg_idsr','prog_reg_lookup','prog_reg_check','prog_reg_reserve','prog_reg_support','prog_reg_complaint','prog_reg_access','prog_reg_remit','prog_reg_credit','prog_reg_claims2','prog_reg_tariffs','prog_reg_expend','prog_reg_maps','prog_reg_linkage'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.%I TO medicuria_programmes_runtime',rel);
 END LOOP;
END $protect$;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
