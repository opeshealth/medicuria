-- MEDICURIA V862 - M11 requesting unit on the laboratory order (drawing 6-laboratory.html, Reports "Where the request came from";
-- owner decision 19 Dec: stamp it on the order). Additive. Written once at POST orders by org.medicuria.laboratory.LabOrderService.createOrder:
-- the unit the orderer chose (ORDERER), otherwise the patient's current ward read through org.medicuria.facility.api.BedWorkReads
-- (PATIENT_WARD), otherwise empty and shown "Not recorded". Orders written before V862 stay empty. The runtime role has no UPDATE on these
-- columns (R091 column grants), so the stamp is never changed afterwards.
ALTER TABLE lab_orders
 ADD COLUMN requesting_unit text CHECK (requesting_unit IS NULL OR (requesting_unit = btrim(requesting_unit) AND length(requesting_unit) BETWEEN 1 AND 120)),
 ADD COLUMN requesting_unit_source text CHECK (requesting_unit_source IS NULL OR requesting_unit_source IN ('ORDERER','PATIENT_WARD')),
 ADD CONSTRAINT lab_orders_requesting_unit_source_ck CHECK ((requesting_unit IS NULL) = (requesting_unit_source IS NULL));
CREATE INDEX lab_orders_requesting_unit_idx ON lab_orders(tenant_id, facility_id, requesting_unit, requested_at) WHERE requesting_unit IS NOT NULL;
