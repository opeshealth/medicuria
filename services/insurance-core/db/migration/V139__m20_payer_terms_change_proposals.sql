-- M20, drawing 1 "Change the rules" (Insurer pays %, Needs permission for, Days to send a claim; "Send for approval").
-- A change of an insurer's terms is a proposal. A second person (never the proposer) approves or refuses it. An approved
-- proposal is applied to the payer in the same transaction; the payer guard lets the terms move only to the values of an
-- APPROVED proposal for that payer, so nobody can change terms by bypassing the approval. Proposals are never edited after
-- the decision and never deleted.
CREATE TABLE medicuria_insurance.payer_term_proposals(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,payer_id uuid NOT NULL,
 patient_share_percent numeric(5,2) CHECK(patient_share_percent IS NULL OR patient_share_percent BETWEEN 0 AND 100),
 claim_days integer CHECK(claim_days IS NULL OR claim_days BETWEEN 1 AND 730),
 needs_authorization_note varchar(500),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=1),
 status varchar(10) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','REFUSED')),
 proposed_by uuid NOT NULL,decided_by uuid,decided_at timestamptz,decision_note varchar(500),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,payer_id) REFERENCES medicuria_insurance.payers(cell_id,facility_id,id),
 CHECK((status='PROPOSED')=(decided_by IS NULL)),
 CHECK(decided_by IS NULL OR decided_by<>proposed_by)
);
CREATE UNIQUE INDEX m20_one_open_term_proposal ON medicuria_insurance.payer_term_proposals(cell_id,facility_id,payer_id) WHERE status='PROPOSED';

CREATE FUNCTION medicuria_insurance.term_proposal_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.status<>'PROPOSED' OR NEW.status NOT IN('APPROVED','REFUSED') OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.payer_id,
   NEW.patient_share_percent,NEW.claim_days,NEW.needs_authorization_note,NEW.reason,NEW.proposed_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.payer_id,OLD.patient_share_percent,OLD.claim_days,
   OLD.needs_authorization_note,OLD.reason,OLD.proposed_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_term_proposal_decided_once' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_term_proposal_guard BEFORE UPDATE ON medicuria_insurance.payer_term_proposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.term_proposal_guard();
CREATE TRIGGER m20_no_delete BEFORE DELETE ON medicuria_insurance.payer_term_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.no_delete();
ALTER TABLE medicuria_insurance.payer_term_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_insurance.payer_term_proposals FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON medicuria_insurance.payer_term_proposals TO medicuria_insurance_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_insurance.payer_term_proposals TO medicuria_insurance_runtime;

ALTER TABLE medicuria_insurance.payers ADD COLUMN needs_authorization_note varchar(500),ADD COLUMN terms_proposal_id uuid;

CREATE OR REPLACE FUNCTION medicuria_insurance.payer_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE terms_moved boolean;
BEGIN
 terms_moved:=ROW(NEW.patient_share_percent,NEW.claim_days,NEW.needs_authorization_note,NEW.terms_proposal_id)
  IS DISTINCT FROM ROW(OLD.patient_share_percent,OLD.claim_days,OLD.needs_authorization_note,OLD.terms_proposal_id);
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.name,NEW.created_by,NEW.created_at,
   NEW.payer_code,NEW.plan_name,NEW.covers,NEW.exclusions)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.name,OLD.created_by,OLD.created_at,
   OLD.payer_code,OLD.plan_name,OLD.covers,OLD.exclusions)
 THEN RAISE EXCEPTION 'm20_invalid_payer_transition' USING ERRCODE='23514';END IF;
 IF terms_moved THEN
  -- Terms move only to the values of an APPROVED proposal for this payer, and the status does not change at the same time.
  IF NEW.status<>OLD.status OR NOT EXISTS(SELECT 1 FROM medicuria_insurance.payer_term_proposals t
    WHERE t.id=NEW.terms_proposal_id AND t.cell_id=NEW.cell_id AND t.facility_id=NEW.facility_id AND t.payer_id=NEW.id
      AND t.status='APPROVED' AND t.patient_share_percent IS NOT DISTINCT FROM NEW.patient_share_percent
      AND t.claim_days IS NOT DISTINCT FROM NEW.claim_days AND t.needs_authorization_note IS NOT DISTINCT FROM NEW.needs_authorization_note)
  THEN RAISE EXCEPTION 'm20_payer_terms_need_approved_proposal' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NOT((OLD.status='DRAFT' AND NEW.status IN('ACTIVE','REFUSED')) OR (OLD.status='ACTIVE' AND NEW.status='SUSPENDED')
        OR (OLD.status='SUSPENDED' AND NEW.status='ACTIVE'))
 THEN RAISE EXCEPTION 'm20_invalid_payer_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
