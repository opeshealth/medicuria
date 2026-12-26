-- MEDICURIA V1515 - M08 and M09: when the pharmacy gave another medicine than the prescribed one, the ward reads the medicine given and its own dose.
-- The pharmacy sends name and dose with the hand-over (only for a changed medicine). They are kept on the hand-over, which is never edited. The prescription itself does not
-- change: the ward reads "given (prescribed: ...)". A dose needs its witness when the prescribed or the given name asks for one.
-- Rows from before have no such name and read as before. Run it before pharmacy-core V1580 and its service.
-- Undo: undo/U1515__m08_the_ward_sees_the_medicine_given.sql
-- Apply R1515 straight after this file
BEGIN;
ALTER TABLE medication_release_handovers
 ADD COLUMN given_display text,
 ADD COLUMN given_dose_value numeric(18,6),
 ADD COLUMN given_dose_unit_code text,
 ADD CONSTRAINT medication_handover_given_complete CHECK ((given_display IS NULL AND given_dose_value IS NULL AND given_dose_unit_code IS NULL)
  OR (length(btrim(given_display)) BETWEEN 1 AND 300 AND given_dose_value > 0 AND length(btrim(given_dose_unit_code)) BETWEEN 1 AND 40) IS TRUE);
-- What the last hand-over of this order gave instead of the prescribed medicine. No row, or empty values: the prescribed one. A hand-over to the wrong person and one
-- of an earlier medicine or dose of the order do not count.
CREATE FUNCTION medication_given_product(t uuid, ord uuid) RETURNS TABLE(display text, dose_value numeric, dose_unit_code text) LANGUAGE sql STABLE SET search_path = public, pg_temp AS $c$
 SELECT h.given_display, h.given_dose_value, h.given_dose_unit_code FROM medication_orders o
  JOIN medication_order_versions v ON v.tenant_id = o.tenant_id AND v.order_id = o.order_id AND v.version = o.current_version
  JOIN medication_release_tickets k ON k.tenant_id = o.tenant_id AND k.order_id = o.order_id
  JOIN medication_order_versions b ON b.tenant_id = k.tenant_id AND b.order_id = k.order_id AND b.version = k.order_version
   AND b.formulary_entry_id = v.formulary_entry_id AND b.dose_value = v.dose_value AND b.dose_unit_code = v.dose_unit_code
  JOIN medication_release_handovers h ON h.tenant_id = k.tenant_id AND h.ticket_id = k.ticket_id
  WHERE o.tenant_id = t AND o.order_id = ord
   AND NOT EXISTS (SELECT 1 FROM medication_release_stops s WHERE s.tenant_id = k.tenant_id AND s.ticket_id = k.ticket_id AND s.resolution = 'GIVEN_IN_ERROR')
  ORDER BY h.occurred_at DESC, h.recorded_at DESC LIMIT 1
$c$;
REVOKE ALL ON FUNCTION medication_given_product(uuid,uuid) FROM PUBLIC;
-- The bodies are those of V1390 and V1507, with the given name beside the prescribed one.
CREATE OR REPLACE FUNCTION medication_dose_is_controlled(t uuid, dose uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $c$
 SELECT EXISTS (SELECT 1 FROM medication_order_doses d
  JOIN medication_orders o ON o.tenant_id = d.tenant_id AND o.order_id = d.order_id
  JOIN medication_order_versions v ON v.tenant_id = o.tenant_id AND v.order_id = o.order_id AND v.version = o.current_version
  LEFT JOIN LATERAL medication_given_product(o.tenant_id, o.order_id) g ON true
  WHERE d.tenant_id = t AND d.dose_id = dose AND (COALESCE(v.controlled, false) OR medication_name_is_controlled(v.medication_display) OR medication_name_is_controlled(g.display)))
$c$;
CREATE OR REPLACE FUNCTION medication_dose_on_witness_list(t uuid, dose uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $c$
 SELECT EXISTS (SELECT 1 FROM medication_order_doses d
  JOIN medication_orders o ON o.tenant_id = d.tenant_id AND o.order_id = d.order_id
  JOIN medication_order_versions v ON v.tenant_id = o.tenant_id AND v.order_id = o.order_id AND v.version = o.current_version
  LEFT JOIN LATERAL medication_given_product(o.tenant_id, o.order_id) g ON true
  WHERE d.tenant_id = t AND d.dose_id = dose AND (medication_name_on_witness_list(o.tenant_id, o.facility_id, v.medication_display)
   OR medication_name_on_witness_list(o.tenant_id, o.facility_id, g.display)))
$c$;
COMMIT;
