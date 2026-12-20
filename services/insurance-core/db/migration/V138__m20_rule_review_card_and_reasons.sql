-- M20, drawing 1 "Insurers & rules" and "Cover & permission":
--  1. A payer rule is PROPOSED when added and is approved or refused by a second person (never the person who added it).
--     Activating the payer (already an independent second person) approves the rules still proposed, in the same transaction.
--     A REFUSED rule never counts. Rules that exist before this migration were in use already: they are APPROVED.
--  2. The cover card number, written once with the cover.
--  3. The reason given for a transition (suspend an insurer, refuse an insurer or rule, end a cover, cancel a claim),
--     append-only and tied to the transition's audit event.
ALTER TABLE medicuria_insurance.payer_rules
 ADD COLUMN review_status varchar(10) NOT NULL DEFAULT 'PROPOSED' CHECK(review_status IN('PROPOSED','APPROVED','REFUSED')),
 ADD COLUMN reviewed_by uuid,
 ADD COLUMN reviewed_at timestamptz;
ALTER TABLE medicuria_insurance.payer_rules DISABLE TRIGGER m20_rule_guard;
UPDATE medicuria_insurance.payer_rules SET review_status='APPROVED',reviewed_by=created_by,reviewed_at=created_at;
ALTER TABLE medicuria_insurance.payer_rules ENABLE TRIGGER m20_rule_guard;
-- Rows approved by the migration carry reviewed_by=created_by; every later review is by another person.
ALTER TABLE medicuria_insurance.payer_rules ADD CONSTRAINT payer_rules_review_check
 CHECK((review_status='PROPOSED')=(reviewed_by IS NULL) AND (review_status='PROPOSED')=(reviewed_at IS NULL)) NOT VALID;
ALTER TABLE medicuria_insurance.payer_rules VALIDATE CONSTRAINT payer_rules_review_check;

CREATE OR REPLACE FUNCTION medicuria_insurance.rule_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.payer_id,NEW.rule_kind,NEW.code_system,NEW.code,NEW.description,
   NEW.requires_authorization,NEW.created_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.payer_id,OLD.rule_kind,OLD.code_system,OLD.code,OLD.description,
   OLD.requires_authorization,OLD.created_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_rule_is_append_only' USING ERRCODE='23514';END IF;
 -- Either a review (PROPOSED -> APPROVED/REFUSED by another person, nothing else changes) or a retirement (only retired_at is set).
 IF OLD.review_status='PROPOSED' AND NEW.review_status IN('APPROVED','REFUSED') THEN
  IF NEW.reviewed_by IS NULL OR NEW.reviewed_by=OLD.created_by OR NEW.reviewed_at IS NULL
     OR NEW.retired_at IS DISTINCT FROM OLD.retired_at OR OLD.retired_at IS NOT NULL
  THEN RAISE EXCEPTION 'm20_rule_review_needs_second_person' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.review_status IS DISTINCT FROM OLD.review_status OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
    OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR OLD.retired_at IS NOT NULL OR NEW.retired_at IS NULL
 THEN RAISE EXCEPTION 'm20_rule_is_append_only' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

ALTER TABLE medicuria_insurance.coverages ADD COLUMN card_ref varchar(80) CHECK(card_ref IS NULL OR length(btrim(card_ref))>=1);
CREATE OR REPLACE FUNCTION medicuria_insurance.coverage_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR OLD.status='ENDED' OR NEW.status<>'ENDED' OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,
  NEW.patient_ref,NEW.payer_id,NEW.policy_ref,NEW.member_ref,NEW.holder_ref,NEW.coverage_from,NEW.created_by,NEW.created_at,NEW.card_ref)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.payer_id,OLD.policy_ref,OLD.member_ref,
  OLD.holder_ref,OLD.coverage_from,OLD.created_by,OLD.created_at,OLD.card_ref)
 THEN RAISE EXCEPTION 'm20_coverage_is_immutable_except_ending' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

CREATE TABLE medicuria_insurance.transition_reasons(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 aggregate_id uuid NOT NULL,audit_event_id uuid NOT NULL REFERENCES medicuria_insurance.audit_events(id),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=1),
 actor_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(audit_event_id)
);
CREATE INDEX m20_transition_reasons_lookup ON medicuria_insurance.transition_reasons(cell_id,facility_id,aggregate_id,created_at);
CREATE TRIGGER m20_immutable BEFORE UPDATE ON medicuria_insurance.transition_reasons FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.immutable();
CREATE TRIGGER m20_no_delete BEFORE DELETE ON medicuria_insurance.transition_reasons FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.no_delete();
ALTER TABLE medicuria_insurance.transition_reasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_insurance.transition_reasons FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON medicuria_insurance.transition_reasons TO medicuria_insurance_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_insurance.transition_reasons TO medicuria_insurance_runtime;
