-- M19 V1321: one consultation fee per arrival, taken from the consultation point (org.medicuria.operations.billing.ConsultationFeePoints).
-- The fee of a point is the ACTIVE mapping TRIAGE_ARRIVAL/<point code> or TRIAGE_ARRIVAL/<point code>:<visit type>; without one the arrival keeps the
-- general fee TRIAGE_ARRIVAL/ARRIVAL. Nothing is mapped here: links are hospital configuration.
-- 1. The database refuses a second live consultation fee for one arrival or triage case, whatever its charge code and account.
-- 2. A fee reversed because the point changed may be charged again when the patient is sent back to the first point. The rule "one charge per source
--    line, account and code" is otherwise unchanged: every other kind of charge still counts its reversed rows.
-- Before running on a hospital with data, this must return no row (the index creation stops the migration otherwise, and nothing is changed):
--   SELECT cell_id,facility_id,source_ref FROM medicuria_operations.m19_charges WHERE source_kind='TRIAGE_ARRIVAL' AND status<>'REVERSED' GROUP BY 1,2,3 HAVING count(*)>1;
-- Rollback: DROP both indexes and add UNIQUE(cell_id,facility_id,account_id,source_kind,source_ref,charge_code) again (only while no fee was charged twice).
BEGIN;
CREATE UNIQUE INDEX m19_charge_source_once ON medicuria_operations.m19_charges(cell_id,facility_id,account_id,source_kind,source_ref,charge_code)
 WHERE source_kind<>'TRIAGE_ARRIVAL' OR status<>'REVERSED';
CREATE UNIQUE INDEX m19_one_fee_per_arrival ON medicuria_operations.m19_charges(cell_id,facility_id,source_ref)
 WHERE source_kind='TRIAGE_ARRIVAL' AND status<>'REVERSED';
ALTER TABLE medicuria_operations.m19_charges DROP CONSTRAINT m19_charges_cell_id_facility_id_account_id_source_kind_sour_key;
COMMIT;
