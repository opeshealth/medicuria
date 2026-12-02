-- SYNTHETIC DATA ONLY. Stands in for the independent legal authority that orders (and later rescinds) a hold; the runtime role has SELECT only
-- on mortuary_legal_holds and M27 has no API that creates or lifts a hold.
-- Place a hold on an unreleased case (a hold on a RELEASED case is refused by the database):
--   PGOPTIONS="-c medicuria.synthetic_only=yes" psql -d <synthetic db> -v ON_ERROR_STOP=1 -v cell=<uuid> -v facility=<uuid> -v case_id=<uuid> \
--     -v authority=HOLD-AUTH-SYN-1 -v reason=COURT_REVIEW -v issuer=<uuid> -f m27_synthetic_legal_hold.sql
-- Rescind it later (the hold basis is immutable; only an irreversible, timestamped rescission is allowed):
--   UPDATE medicuria_operations.mortuary_legal_holds SET active=false, rescinded_at=clock_timestamp() WHERE case_id='<case uuid>' AND active;
DO $$ BEGIN
  IF coalesce(current_setting('medicuria.synthetic_only', true),'') <> 'yes' THEN
    RAISE EXCEPTION 'refused: set medicuria.synthetic_only=yes to confirm this is a synthetic-data database';
  END IF;
END $$;
INSERT INTO medicuria_operations.mortuary_legal_holds (hold_id,cell_id,facility_id,case_id,authority_ref,reason_code,ordered_by)
VALUES (gen_random_uuid(),:'cell'::uuid,:'facility'::uuid,:'case_id'::uuid,:'authority',:'reason',:'issuer'::uuid);
