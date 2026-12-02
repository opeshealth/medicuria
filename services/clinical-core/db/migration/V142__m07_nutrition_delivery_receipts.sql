-- Consumer-specific state. The shared clinical outbox remains immutable and retains its own dispatch state.
CREATE SCHEMA m07_nutrition_delivery;
REVOKE ALL ON SCHEMA m07_nutrition_delivery FROM PUBLIC;

CREATE TABLE m07_nutrition_delivery.bindings (
 database_login name PRIMARY KEY,
 cell_id uuid NOT NULL, tenant_id uuid NOT NULL, facility_id uuid NOT NULL,
 writer_actor uuid NOT NULL, nutrition_origin text NOT NULL, writer_audience text NOT NULL,
 issuer text NOT NULL, consent_origin text NOT NULL, consent_recipient text NOT NULL,
 authorized_from timestamptz NOT NULL, authorized_until timestamptz NOT NULL,
 CHECK(authorized_until>authorized_from),
 UNIQUE(cell_id,tenant_id,facility_id)
);
ALTER TABLE m07_nutrition_delivery.bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE m07_nutrition_delivery.bindings FORCE ROW LEVEL SECURITY;
CREATE POLICY site_commissioning ON m07_nutrition_delivery.bindings TO CURRENT_USER USING(true) WITH CHECK(true);
CREATE POLICY own_binding ON m07_nutrition_delivery.bindings FOR SELECT
 USING(database_login=session_user AND authorized_from<=clock_timestamp() AND authorized_until>clock_timestamp());

CREATE TABLE m07_nutrition_delivery.receipts (
 tenant_id uuid NOT NULL,facility_id uuid NOT NULL,source_event_id uuid NOT NULL,
 patient_id uuid NOT NULL,list_version bigint NOT NULL CHECK(list_version>0),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 last_error text,completed_at timestamptz, disposition text CHECK(disposition IN ('DELIVERED','SUPERSEDED')),
 CHECK((completed_at IS NULL)=(disposition IS NULL)),
 PRIMARY KEY(tenant_id,facility_id,source_event_id),
 FOREIGN KEY(tenant_id,facility_id,source_event_id) REFERENCES public.clinical_outbox(tenant_id,facility_id,event_id)
);
CREATE INDEX m07_nutrition_due ON m07_nutrition_delivery.receipts(tenant_id,facility_id,next_attempt_at,source_event_id)
 WHERE completed_at IS NULL;
CREATE INDEX m07_nutrition_delivered_patient ON m07_nutrition_delivery.receipts(tenant_id,facility_id,patient_id,list_version)
 WHERE disposition='DELIVERED';
ALTER TABLE m07_nutrition_delivery.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE m07_nutrition_delivery.receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY assigned_hospital ON m07_nutrition_delivery.receipts USING(EXISTS(
 SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
 AND b.tenant_id=receipts.tenant_id AND b.facility_id=receipts.facility_id))
 WITH CHECK(EXISTS(SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
 AND b.tenant_id=receipts.tenant_id AND b.facility_id=receipts.facility_id));
