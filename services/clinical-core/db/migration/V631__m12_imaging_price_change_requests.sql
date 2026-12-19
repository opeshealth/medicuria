-- M12 imaging: "Ask finance for a price change" (drawing 8 price list). The imaging department records the request here and the
-- same transaction writes the outbox event imaging.price_change_requested for operations billing. Imaging never changes a price.
CREATE TABLE imaging_price_requests (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 price_request_id uuid NOT NULL,
 command_id uuid NOT NULL,
 charge_code text NOT NULL CHECK (charge_code ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
 proposed_minor bigint NOT NULL CHECK (proposed_minor BETWEEN 0 AND 1000000000000),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, price_request_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE INDEX imaging_price_requests_recent_idx ON imaging_price_requests(tenant_id, facility_id, requested_at DESC);
ALTER TABLE imaging_price_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_price_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_price_requests FROM PUBLIC;
CREATE FUNCTION imaging_price_requests_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'price change requests are append-only' USING ERRCODE = '23514';
END $guard$;
CREATE TRIGGER imaging_price_requests_guard BEFORE UPDATE OR DELETE ON imaging_price_requests FOR EACH ROW EXECUTE FUNCTION imaging_price_requests_guard();
