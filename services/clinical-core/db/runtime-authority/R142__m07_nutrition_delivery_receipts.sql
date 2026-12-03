-- Row policies for the optional nutrition delivery login. Table privileges are commissioned separately.
BEGIN;
CREATE POLICY site_commissioning ON m07_nutrition_delivery.bindings TO CURRENT_USER USING(true) WITH CHECK(true);
CREATE POLICY own_binding ON m07_nutrition_delivery.bindings FOR SELECT
 USING(database_login=session_user AND authorized_from<=clock_timestamp() AND authorized_until>clock_timestamp());
CREATE POLICY assigned_hospital ON m07_nutrition_delivery.receipts USING(EXISTS(
 SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
 AND b.tenant_id=receipts.tenant_id AND b.facility_id=receipts.facility_id))
 WITH CHECK(EXISTS(SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
 AND b.tenant_id=receipts.tenant_id AND b.facility_id=receipts.facility_id));
COMMIT;
