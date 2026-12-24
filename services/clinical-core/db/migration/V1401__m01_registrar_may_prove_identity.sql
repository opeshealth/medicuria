-- MEDICURIA M01 V1401 - whoever registered a patient may also prove that identity for a booking, without a colleague (owner's rule: the shortest real path by default).
-- Until now a hospital with one person at the desk could not book for a patient that person had registered. The hospital may ask for a second person again.
-- The choice is stamped on each proof by the database, so the check below reads what was in force and no service can write its own answer.
-- Not changed: a VERIFIED identity still has two people, the one who registered and the one who verified (V172). An earlier service refuses as before.
BEGIN;
ALTER TABLE patient_identity_proof_settings ADD COLUMN registrar_may_prove boolean NOT NULL DEFAULT true;
ALTER TABLE patient_identity_proofs ADD COLUMN registrar_alone_allowed boolean NOT NULL DEFAULT false;
CREATE FUNCTION patient_identity_proof_stamp() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $f$
BEGIN
 NEW.registrar_alone_allowed := NEW.assurance = 'PROVISIONAL' AND COALESCE((SELECT s.registrar_may_prove FROM public.patient_identity_proof_settings s
  WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1), true);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION patient_identity_proof_stamp() FROM PUBLIC;
CREATE TRIGGER patient_identity_proofs_stamp BEFORE INSERT ON patient_identity_proofs FOR EACH ROW EXECUTE FUNCTION patient_identity_proof_stamp();
-- The check of V172 has no name of its own: it is found by the two columns it compares.
DO $d$
DECLARE found text[];
BEGIN
 SELECT array_agg(conname::text) INTO found FROM pg_constraint WHERE conrelid = 'public.patient_identity_proofs'::regclass AND contype = 'c'
  AND pg_get_constraintdef(oid) LIKE '%approved_by <> actor_id%';
 IF COALESCE(cardinality(found), 0) <> 1 THEN RAISE EXCEPTION 'v1401_second_person_check_not_found'; END IF;
 EXECUTE format('ALTER TABLE public.patient_identity_proofs DROP CONSTRAINT %I', found[1]);
END $d$;
ALTER TABLE patient_identity_proofs ADD CONSTRAINT patient_identity_proofs_second_person
 CHECK (co_approved_by IS NOT NULL OR approved_by <> actor_id OR registrar_alone_allowed);
COMMIT;
