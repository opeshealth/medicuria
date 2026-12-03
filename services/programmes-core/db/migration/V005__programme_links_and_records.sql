-- MEDICURIA integrated health programmes: the records the remaining malaria (MAL), coverage (UHC) and hospital finance (FIN) pages need.
-- Programmes keep references to the records of their owner modules (triage M03, diagnosis M05, laboratory M11, medication M08/M09/M13, admission M04,
-- referral M16, obstetrics M17, billing M19, payer M20); they never copy a chart, an order, a dose, a charge or a claim.
-- Everything ships empty: approved code lists, outcomes, deliveries, applications, remittances and cost centres exist only when the hospital's
-- authorised people enter them, and every decision needs a second person.
BEGIN;

-- Approved code lists of a programme: malaria test codes (MAL-F-P03/P04), intervention products (MAL-F-P10/P12), commodities (MAL-F-P13) and the
-- health-accounts crosswalk (FIN-F-P13). A list is a DRAFT until a second person activates it with an approval reference. Nothing is shipped.
CREATE TABLE medicuria_programmes.code_lists(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 programme varchar(8) NOT NULL CHECK(programme IN('MAL','UHC','FIN')), purpose varchar(16) NOT NULL CHECK(purpose IN('TEST','PRODUCT','COMMODITY','SHA_CROSSWALK')),
 revision int NOT NULL CHECK(revision>=1), status varchar(8) NOT NULL CHECK(status IN('DRAFT','ACTIVE','RETIRED','REJECTED')),
 codes text[] NOT NULL CHECK(cardinality(codes) BETWEEN 1 AND 500), approval_ref varchar(120) NOT NULL,
 created_by uuid NOT NULL, approved_by uuid, reason varchar(300) NOT NULL, decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,programme,purpose,revision),
 CHECK(status IN('DRAFT','REJECTED') OR approved_by IS NOT NULL), CHECK(approved_by IS NULL OR approved_by<>created_by));
CREATE UNIQUE INDEX code_lists_one_active ON medicuria_programmes.code_lists(cell_id,facility_id,programme,purpose) WHERE status='ACTIVE';

-- A reference from a programme case or patient to the owner record: MAL-F-P02 (triage, diagnosis), P03/P04 (laboratory), P07 (treatment), P08
-- (admission, referral), P10 (obstetric episode). Only references: the owner module keeps the record and decides on it.
CREATE TABLE medicuria_programmes.care_links(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 page_id varchar(12) NOT NULL CHECK(page_id ~ '^MAL-F-P(0[2-4]|0[7-8]|10)$'), case_id uuid REFERENCES medicuria_programmes.sur_cases(id), patient_ref uuid NOT NULL,
 kind varchar(16) NOT NULL, target_module varchar(4) NOT NULL, target_ref varchar(120) NOT NULL, target_version int CHECK(target_version>=1),
 test_code varchar(120), event_id uuid, status varchar(9) NOT NULL CHECK(status IN('ACTIVE','WITHDRAWN')),
 reason varchar(300) NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 withdrawn_by uuid, withdraw_reason varchar(300), withdrawn_at timestamptz, version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK((kind,target_module) IN(('TRIAGE','M03'),('DIAGNOSIS','M05'),('LAB_ORDER','M11'),('LAB_RESULT','M11'),('PRESCRIPTION','M08'),('ADMINISTRATION','M09'),
  ('DISPENSE','M13'),('ADMISSION','M04'),('DISCHARGE','M04'),('REFERRAL','M16'),('ANC_EPISODE','M17'))),
 CHECK(kind NOT IN('LAB_ORDER','LAB_RESULT') OR test_code IS NOT NULL), CHECK(kind<>'LAB_RESULT' OR (target_version IS NOT NULL AND event_id IS NOT NULL)),
 CHECK(status='ACTIVE' OR (withdrawn_by IS NOT NULL AND withdraw_reason IS NOT NULL)));
CREATE UNIQUE INDEX care_links_once ON medicuria_programmes.care_links(cell_id,facility_id,kind,target_ref,coalesce(target_version,0),coalesce(case_id,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE status='ACTIVE';

-- MAL-F-P09: outcome and attribution of an episode. Each revision supersedes the one before; the first is UNKNOWN until someone knows.
-- An attribution other than UNKNOWN is a proposal until a second person reviews it.
CREATE TABLE medicuria_programmes.episode_outcomes(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL REFERENCES medicuria_programmes.sur_cases(id),
 revision int NOT NULL CHECK(revision>=1), outcome varchar(20) NOT NULL CHECK(outcome IN('UNKNOWN','RECOVERED','DIED','TRANSFERRED_OUT','LOST_TO_FOLLOW_UP','ON_TREATMENT')),
 attribution varchar(16) NOT NULL CHECK(attribution IN('UNKNOWN','ATTRIBUTED','NOT_ATTRIBUTED')), outcome_date date, source_ref varchar(120),
 status varchar(10) NOT NULL CHECK(status IN('PROPOSED','REVIEWED','REJECTED','SUPERSEDED')), event_id uuid,
 reason varchar(300) NOT NULL, created_by uuid NOT NULL, reviewed_by uuid, review_reason varchar(300), reviewed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,case_id,revision), CHECK(reviewed_by IS NULL OR reviewed_by<>created_by),
 CHECK(status NOT IN('REVIEWED','REJECTED') OR reviewed_by IS NOT NULL), CHECK(outcome='UNKNOWN' OR outcome_date IS NOT NULL));
CREATE UNIQUE INDEX episode_outcomes_one_proposal ON medicuria_programmes.episode_outcomes(cell_id,facility_id,case_id) WHERE status='PROPOSED';

-- MAL-F-P10 and P12: a delivered prevention or campaign intervention. The product comes from the approved PRODUCT list; dose and regimen are not
-- shipped. A pregnancy intervention names the M17 obstetric episode; a campaign delivery names its round. Stock issue stays in M22.
CREATE TABLE medicuria_programmes.interventions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, programme varchar(8) NOT NULL CHECK(programme='MAL'),
 kind varchar(10) NOT NULL CHECK(kind IN('ANTENATAL','CAMPAIGN')), patient_ref uuid, obstetric_episode_ref varchar(120), campaign_round varchar(120),
 product_code varchar(120) NOT NULL, quantity varchar(20) NOT NULL CHECK(quantity ~ '^[0-9]{1,9}(\.[0-9]{1,3})?$'), unit varchar(40) NOT NULL,
 delivery_status varchar(14) NOT NULL CHECK(delivery_status IN('DELIVERED','NOT_DELIVERED')), not_delivered_reason varchar(120),
 delivered_at timestamptz NOT NULL, policy_version varchar(120) NOT NULL, code_list_id uuid NOT NULL REFERENCES medicuria_programmes.code_lists(id),
 status varchar(8) NOT NULL CHECK(status IN('RECORDED','VOIDED')), event_id uuid NOT NULL, synthetic boolean NOT NULL,
 reason varchar(300) NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 voided_by uuid, void_reason varchar(300), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK(kind<>'ANTENATAL' OR (patient_ref IS NOT NULL AND obstetric_episode_ref IS NOT NULL)), CHECK(kind<>'CAMPAIGN' OR campaign_round IS NOT NULL),
 CHECK(delivery_status='DELIVERED' OR not_delivered_reason IS NOT NULL), CHECK(status='RECORDED' OR (voided_by IS NOT NULL AND void_reason IS NOT NULL)));

-- UHC-F-P03, P09, P10, P11: requests the facility makes for a patient to a coverage authority or to its own committee. The membership number,
-- the subsidy and the appeal outcome are decided outside the requester: a second person records the decision with the authority reference.
-- Money moves only in M19 and claims stay in M20; this keeps the request, its evidence references and the decision.
CREATE TABLE medicuria_programmes.applications(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(12) NOT NULL CHECK(kind IN('ENROLMENT','SUBSIDY','CONTRIBUTION','GRIEVANCE')), patient_ref uuid NOT NULL, scheme_ref varchar(120) NOT NULL,
 subject varchar(300) NOT NULL, evidence_refs text[] NOT NULL DEFAULT '{}' CHECK(cardinality(evidence_refs)<=20), amount_minor bigint CHECK(amount_minor>=0), currency char(3),
 status varchar(12) NOT NULL CHECK(status IN('SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','WITHDRAWN')),
 authority_ref varchar(120), owner_record_ref varchar(120), decision_reason varchar(300),
 created_by uuid NOT NULL, reviewer uuid, decided_by uuid, decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK((amount_minor IS NULL)=(currency IS NULL)), CHECK(currency IS NULL OR currency ~ '^[A-Z]{3}$'),
 CHECK(decided_by IS NULL OR decided_by<>created_by), CHECK(reviewer IS NULL OR reviewer<>created_by),
 CHECK(status NOT IN('APPROVED','REJECTED') OR (decided_by IS NOT NULL AND decision_reason IS NOT NULL)),
 CHECK(status<>'APPROVED' OR kind='GRIEVANCE' OR authority_ref IS NOT NULL));
CREATE TABLE medicuria_programmes.application_events(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, application_id uuid NOT NULL REFERENCES medicuria_programmes.applications(id),
 action varchar(12) NOT NULL CHECK(action IN('SUBMITTED','REVIEWING','APPROVED','REJECTED','WITHDRAWN','LINKED')), status varchar(12) NOT NULL,
 reason varchar(300) NOT NULL, reference varchar(120), actor_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);

-- FIN-F-P09: remittance advice from a payer, matched line by line to M20 claims. A difference is never written off here: it waits in the queue until
-- a second person resolves it with the M19 or M20 record that settles it.
CREATE TABLE medicuria_programmes.remittances(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, payer_ref varchar(120) NOT NULL, remittance_ref varchar(120) NOT NULL,
 value_date date NOT NULL, currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), total_minor bigint NOT NULL CHECK(total_minor>=0),
 created_by uuid NOT NULL, reason varchar(300) NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,payer_ref,remittance_ref));
CREATE TABLE medicuria_programmes.remittance_lines(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, remittance_id uuid NOT NULL REFERENCES medicuria_programmes.remittances(id),
 line_no int NOT NULL CHECK(line_no BETWEEN 1 AND 5000), claim_ref varchar(120) NOT NULL, claimed_minor bigint NOT NULL CHECK(claimed_minor>=0), paid_minor bigint NOT NULL CHECK(paid_minor>=0),
 status varchar(10) NOT NULL CHECK(status IN('MATCHED','DIFFERENCE','PROPOSED','RESOLVED')), resolution varchar(16) CHECK(resolution IN('DENIAL_APPEAL','PARTIAL_ACCEPTED','PAYER_ERROR','POSTED')),
 owner_record_ref varchar(120), proposed_by uuid, resolved_by uuid, resolve_reason varchar(300), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,remittance_id,line_no), CHECK(status<>'MATCHED' OR claimed_minor=paid_minor),
 CHECK(status NOT IN('PROPOSED','RESOLVED') OR (resolution IS NOT NULL AND owner_record_ref IS NOT NULL AND proposed_by IS NOT NULL)),
 CHECK(status<>'RESOLVED' OR (resolved_by IS NOT NULL AND resolved_by<>proposed_by)));

-- FIN-F-P11: cost centres and versioned cost snapshots. A snapshot carries the finance approval reference of its allocation basis and is approved by
-- a second person; Medicuria ships no basis and no cost (gate G4).
CREATE TABLE medicuria_programmes.cost_centres(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, code varchar(80) NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$'),
 label_en varchar(160) NOT NULL, label_fr varchar(160) NOT NULL, status varchar(8) NOT NULL CHECK(status IN('ACTIVE','RETIRED')),
 created_by uuid NOT NULL, reason varchar(300) NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,code));
CREATE TABLE medicuria_programmes.cost_snapshots(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, cost_centre_id uuid NOT NULL REFERENCES medicuria_programmes.cost_centres(id),
 period_start date NOT NULL, period_end date NOT NULL CHECK(period_end>period_start), revision int NOT NULL CHECK(revision>=1),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), direct_minor bigint NOT NULL CHECK(direct_minor>=0), allocated_minor bigint NOT NULL CHECK(allocated_minor>=0),
 allocation_basis varchar(120) NOT NULL, finance_approval_ref varchar(120) NOT NULL, source_refs text[] NOT NULL CHECK(cardinality(source_refs) BETWEEN 1 AND 50),
 status varchar(10) NOT NULL CHECK(status IN('DRAFT','APPROVED','REJECTED','SUPERSEDED')), created_by uuid NOT NULL, approved_by uuid, reason varchar(300) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz, version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,cost_centre_id,period_start,revision), CHECK(approved_by IS NULL OR approved_by<>created_by),
 CHECK(status NOT IN('APPROVED','SUPERSEDED') OR approved_by IS NOT NULL));
CREATE UNIQUE INDEX cost_snapshots_one_draft ON medicuria_programmes.cost_snapshots(cell_id,facility_id,cost_centre_id,period_start) WHERE status='DRAFT';

CREATE TRIGGER code_lists_row BEFORE UPDATE OR DELETE ON medicuria_programmes.code_lists FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','decided_at','version');
CREATE TRIGGER code_lists_status BEFORE UPDATE ON medicuria_programmes.code_lists FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>ACTIVE','DRAFT>REJECTED','ACTIVE>RETIRED');
CREATE TRIGGER care_links_row BEFORE UPDATE OR DELETE ON medicuria_programmes.care_links FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','withdrawn_by','withdraw_reason','withdrawn_at','version');
CREATE TRIGGER care_links_status BEFORE UPDATE ON medicuria_programmes.care_links FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('ACTIVE>WITHDRAWN');
CREATE TRIGGER episode_outcomes_row BEFORE UPDATE OR DELETE ON medicuria_programmes.episode_outcomes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','reviewed_by','review_reason','reviewed_at','event_id','version');
CREATE TRIGGER episode_outcomes_status BEFORE UPDATE ON medicuria_programmes.episode_outcomes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PROPOSED>REVIEWED','PROPOSED>REJECTED','REVIEWED>SUPERSEDED');
CREATE TRIGGER interventions_row BEFORE UPDATE OR DELETE ON medicuria_programmes.interventions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','voided_by','void_reason','version');
CREATE TRIGGER interventions_status BEFORE UPDATE ON medicuria_programmes.interventions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('RECORDED>VOIDED');
CREATE TRIGGER applications_row BEFORE UPDATE OR DELETE ON medicuria_programmes.applications FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row(
 'status','authority_ref','owner_record_ref','decision_reason','reviewer','decided_by','decided_at','updated_at','version');
CREATE TRIGGER applications_status BEFORE UPDATE ON medicuria_programmes.applications FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status(
 'SUBMITTED>UNDER_REVIEW','SUBMITTED>WITHDRAWN','UNDER_REVIEW>APPROVED','UNDER_REVIEW>REJECTED','UNDER_REVIEW>WITHDRAWN','APPROVED>APPROVED');
CREATE TRIGGER application_events_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.application_events FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
CREATE TRIGGER remittances_row BEFORE UPDATE OR DELETE ON medicuria_programmes.remittances FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('version');
CREATE TRIGGER remittance_lines_row BEFORE UPDATE OR DELETE ON medicuria_programmes.remittance_lines FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row(
 'status','resolution','owner_record_ref','proposed_by','resolved_by','resolve_reason','version');
CREATE TRIGGER remittance_lines_status BEFORE UPDATE ON medicuria_programmes.remittance_lines FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DIFFERENCE>PROPOSED','PROPOSED>RESOLVED','PROPOSED>DIFFERENCE');
CREATE TRIGGER cost_centres_row BEFORE UPDATE OR DELETE ON medicuria_programmes.cost_centres FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','version');
CREATE TRIGGER cost_centres_status BEFORE UPDATE ON medicuria_programmes.cost_centres FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('ACTIVE>RETIRED');
CREATE TRIGGER cost_snapshots_row BEFORE UPDATE OR DELETE ON medicuria_programmes.cost_snapshots FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','decided_at','version');
CREATE TRIGGER cost_snapshots_status BEFORE UPDATE ON medicuria_programmes.cost_snapshots FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>APPROVED','DRAFT>REJECTED','APPROVED>SUPERSEDED');

DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['code_lists','care_links','episode_outcomes','interventions','applications','application_events','remittances','remittance_lines','cost_centres','cost_snapshots'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $protect$;
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.code_lists,medicuria_programmes.care_links,medicuria_programmes.episode_outcomes,medicuria_programmes.interventions,
 medicuria_programmes.applications,medicuria_programmes.remittances,medicuria_programmes.remittance_lines,medicuria_programmes.cost_centres,medicuria_programmes.cost_snapshots TO medicuria_programmes_runtime;
GRANT SELECT,INSERT ON medicuria_programmes.application_events TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
