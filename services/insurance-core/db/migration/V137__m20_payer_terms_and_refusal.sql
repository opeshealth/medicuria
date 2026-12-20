-- M20: the payer terms the drawings show (drawing 1 "Insurers & rules", drawing 17 "Payers and plans") and the drawn
-- "Refuse" of a proposed insurer. Terms are written once, when the payer is proposed, and are reviewed by the independent
-- person who activates (or refuses) it; afterwards they are frozen like the name. A changed term is a new payer proposal.
-- REFUSED is final. The refuser is stamped in activated_by (the deciding person), so the existing CHECK
-- (activated_by <> created_by) also forbids anyone refusing their own proposal.
ALTER TABLE medicuria_insurance.payers
 ADD COLUMN payer_code varchar(40) CHECK(payer_code IS NULL OR payer_code ~ '^[A-Za-z0-9_.-]{1,40}$'),
 ADD COLUMN plan_name varchar(160),
 ADD COLUMN covers varchar(500),
 ADD COLUMN patient_share_percent numeric(5,2) CHECK(patient_share_percent IS NULL OR patient_share_percent BETWEEN 0 AND 100),
 ADD COLUMN claim_days integer CHECK(claim_days IS NULL OR claim_days BETWEEN 1 AND 730),
 ADD COLUMN exclusions varchar(500),
 ADD COLUMN decision_note varchar(500);

ALTER TABLE medicuria_insurance.payers DROP CONSTRAINT IF EXISTS payers_status_check;
ALTER TABLE medicuria_insurance.payers ADD CONSTRAINT payers_status_check CHECK(status IN('DRAFT','ACTIVE','SUSPENDED','REFUSED'));

CREATE OR REPLACE FUNCTION medicuria_insurance.payer_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.name,NEW.created_by,NEW.created_at,
   NEW.payer_code,NEW.plan_name,NEW.covers,NEW.patient_share_percent,NEW.claim_days,NEW.exclusions)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.name,OLD.created_by,OLD.created_at,
   OLD.payer_code,OLD.plan_name,OLD.covers,OLD.patient_share_percent,OLD.claim_days,OLD.exclusions)
  OR NOT((OLD.status='DRAFT' AND NEW.status IN('ACTIVE','REFUSED')) OR (OLD.status='ACTIVE' AND NEW.status='SUSPENDED')
         OR (OLD.status='SUSPENDED' AND NEW.status='ACTIVE'))
 THEN RAISE EXCEPTION 'm20_invalid_payer_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
