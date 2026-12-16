-- MEDICURIA V522: department stock requests (M22, drawn in docs/drawings SYNC-CONTRACT and
-- 7-stock-office.html; screened in apps/web/lib/stock-requests/api.ts). Until now every call failed
-- unavailable: this migration adds the tables behind contract
-- contracts/openapi/medicuria-operations-m22-stock-requests-v1.json. Additive only. The stock ledger
-- (stock_balances / stock_lots / stock_movements / stock_custody_records) is reused, not duplicated:
-- picking writes RESERVE movements and raises stock_balances.reserved, issuing writes ISSUE movements
-- (on_hand/reserved down) plus one custody record per issue leg to the request's unit, undoing a pick
-- writes RELEASE movements. Available stock everywhere stays on_hand - reserved - held over lots that
-- are not expired, exactly as V520/V025 compute it.
--
-- Requesting units are hospital data, seeded here as rows (never code): the six drawn departments for
-- every (cell, facility) already known from workforce_grants, with NO members. Administrators assign
-- members by actor id (staff UUIDs):
--   INSERT INTO medicuria_operations.stock_request_unit_members
--     (cell_id, facility_id, unit_code, actor_id, role, added_by)
--   VALUES ('<cell>', '<facility>', 'NURSING_WARD', '<staff-actor-uuid>', 'REQUESTER', '<admin-uuid>');
-- role is REQUESTER or HEAD (the head of department decides head approvals). In the synthetic demo the
-- cell/facility and staff UUIDs are the $CELL/$FACILITY and persona values in deploy/synthetic/init
-- (ids.env / personas.catalog); the service also re-seeds these six units lazily for a facility that
-- has none yet, because a facility created after this migration would otherwise have no units to assign.
BEGIN;

CREATE TABLE medicuria_operations.stock_request_units(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 unit_code varchar(32) NOT NULL CHECK(unit_code ~ '^[A-Z0-9_]{2,32}$'),
 name_en varchar(240) NOT NULL CHECK(btrim(name_en)<>''),
 name_fr varchar(240) NOT NULL CHECK(btrim(name_fr)<>''),
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,unit_code)
);

CREATE TABLE medicuria_operations.stock_request_unit_members(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 unit_code varchar(32) NOT NULL,
 actor_id uuid NOT NULL,
 role varchar(16) NOT NULL CHECK(role IN('REQUESTER','HEAD')),
 added_by uuid NOT NULL,
 added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,unit_code,actor_id),
 FOREIGN KEY(cell_id,facility_id,unit_code)
  REFERENCES medicuria_operations.stock_request_units(cell_id,facility_id,unit_code)
);

CREATE TABLE medicuria_operations.stock_request_counters(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 next_number bigint NOT NULL DEFAULT 1 CHECK(next_number>=1),
 PRIMARY KEY(cell_id,facility_id)
);

CREATE TABLE medicuria_operations.stock_requests(
 request_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 request_no varchar(16) NOT NULL CHECK(request_no ~ '^REQ-[0-9]{4,9}$'),
 unit_code varchar(32) NOT NULL,
 status varchar(16) NOT NULL CHECK(status IN
  ('DRAFT','HEAD_APPROVAL','SUBMITTED','APPROVED','REJECTED','PICKED','ISSUED','PART_ISSUED','RECEIVED','CANCELLED')),
 priority varchar(16) NOT NULL CHECK(priority IN('ROUTINE','URGENT','EMERGENCY')),
 needed_by date NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 -- Approval policy stamped from the facility settings at create and again at submit (the settings in
 -- FacilitySettings M22: request_head_approval_required default 0, request_office_approval_required
 -- default 1, request_receipt_by_other_required default 1), so a later settings change cannot rewrite
 -- a request already in flight, and the checks below read the stamp on the row.
 approval_required boolean NOT NULL,
 head_approval_required boolean NOT NULL,
 receipt_by_other_required boolean NOT NULL,
 requested_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 submitted_at timestamptz,
 head_approved_by uuid, head_approved_at timestamptz,
 approved_by uuid, approved_at timestamptz, approval_note varchar(500),
 rejected_by uuid, rejected_at timestamptz, rejection_reason varchar(500),
 picked_by uuid, picked_at timestamptz,
 pick_sequence integer NOT NULL DEFAULT 0 CHECK(pick_sequence>=0),
 issue_sequence integer NOT NULL DEFAULT 0 CHECK(issue_sequence>=0),
 issue_ref varchar(160), issued_by uuid, issued_at timestamptz,
 carried_by varchar(160),
 received_by uuid, received_at timestamptz, short_reason varchar(500),
 cancelled_by uuid, cancelled_at timestamptz, cancel_reason varchar(500),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,request_no),
 FOREIGN KEY(cell_id,facility_id,unit_code)
  REFERENCES medicuria_operations.stock_request_units(cell_id,facility_id,unit_code),
 -- Nobody approves or rejects their own request (office or head), whatever the settings say.
 CHECK(approved_by IS NULL OR approved_by<>requested_by),
 CHECK(rejected_by IS NULL OR rejected_by<>requested_by),
 CHECK(head_approved_by IS NULL OR head_approved_by<>requested_by),
 -- The issuer cannot confirm receipt of their own issue when the stamped setting requires another person.
 CHECK(NOT receipt_by_other_required OR received_by IS NULL OR issued_by IS NULL OR received_by<>issued_by),
 CHECK(status<>'HEAD_APPROVAL' OR head_approval_required),
 CHECK(status<>'SUBMITTED' OR approval_required),
 CHECK(status<>'APPROVED' OR approved_by IS NOT NULL OR NOT approval_required),
 CHECK(status<>'PICKED' OR picked_by IS NOT NULL),
 CHECK(status NOT IN('ISSUED','PART_ISSUED','RECEIVED') OR issued_by IS NOT NULL),
 CHECK(status<>'RECEIVED' OR (received_by IS NOT NULL AND received_at IS NOT NULL)),
 CHECK(status<>'REJECTED' OR (rejected_by IS NOT NULL AND rejected_at IS NOT NULL AND rejection_reason IS NOT NULL)),
 CHECK(status<>'CANCELLED' OR (cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL))
);
CREATE INDEX stock_requests_queue ON medicuria_operations.stock_requests
 (cell_id,facility_id,status,created_at DESC,request_id);
CREATE INDEX stock_requests_unit ON medicuria_operations.stock_requests
 (cell_id,facility_id,unit_code,status,created_at DESC);

CREATE TABLE medicuria_operations.stock_request_lines(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 request_id uuid NOT NULL REFERENCES medicuria_operations.stock_requests(request_id),
 line_no integer NOT NULL CHECK(line_no>=1),
 stock_item_id uuid NOT NULL,
 sku varchar(160), title varchar(240), unit varchar(40),
 quantity_requested bigint NOT NULL CHECK(quantity_requested>=1 AND quantity_requested<=1000000000),
 quantity_approved bigint CHECK(quantity_approved IS NULL OR (quantity_approved>=0 AND quantity_approved<=quantity_requested)),
 approval_note varchar(500),
 quantity_picked bigint NOT NULL DEFAULT 0 CHECK(quantity_picked>=0),
 quantity_issued bigint NOT NULL DEFAULT 0 CHECK(quantity_issued>=0),
 quantity_received bigint NOT NULL DEFAULT 0 CHECK(quantity_received>=0),
 PRIMARY KEY(request_id,line_no),
 UNIQUE(request_id,stock_item_id),
 UNIQUE(cell_id,facility_id,request_id,line_no),
 FOREIGN KEY(cell_id,facility_id,stock_item_id)
  REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 CHECK(quantity_received<=quantity_issued),
 CHECK(quantity_approved IS NULL OR quantity_issued<=quantity_approved),
 CHECK(quantity_approved IS NULL OR quantity_picked<=quantity_approved),
 CHECK(quantity_picked<=quantity_requested AND quantity_issued<=quantity_requested)
);

CREATE TABLE medicuria_operations.stock_request_picks(
 pick_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 line_no integer NOT NULL,
 lot_code varchar(160) NOT NULL,
 bin_code varchar(160) NOT NULL,
 expiry_date date,
 quantity bigint NOT NULL CHECK(quantity>=1 AND quantity<=1000000000),
 state varchar(10) NOT NULL CHECK(state IN('PICKED','ISSUED','UNDONE')),
 pick_ref varchar(160) NOT NULL,
 issue_ref varchar(160),
 picked_by uuid NOT NULL,
 picked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 FOREIGN KEY(cell_id,facility_id,request_id,line_no)
  REFERENCES medicuria_operations.stock_request_lines(cell_id,facility_id,request_id,line_no),
 CHECK(state<>'ISSUED' OR issue_ref IS NOT NULL)
);
CREATE INDEX stock_request_picks_request ON medicuria_operations.stock_request_picks
 (cell_id,facility_id,request_id,state,line_no,pick_id);

-- Append-only timeline shown on both drawn screens. No UPDATE/DELETE grant for the runtime role.
CREATE TABLE medicuria_operations.stock_request_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 request_id uuid NOT NULL REFERENCES medicuria_operations.stock_requests(request_id),
 action varchar(32) NOT NULL,
 from_status varchar(16),
 to_status varchar(16) NOT NULL,
 actor_id uuid NOT NULL,
 note varchar(500),
 command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(from_status IS NULL OR from_status IN
  ('DRAFT','HEAD_APPROVAL','SUBMITTED','APPROVED','REJECTED','PICKED','ISSUED','PART_ISSUED','RECEIVED','CANCELLED')),
 CHECK(to_status IN
  ('DRAFT','HEAD_APPROVAL','SUBMITTED','APPROVED','REJECTED','PICKED','ISSUED','PART_ISSUED','RECEIVED','CANCELLED'))
);
CREATE INDEX stock_request_events_request ON medicuria_operations.stock_request_events
 (cell_id,facility_id,request_id,occurred_at,event_id);

-- Exactly-once per (actor, command) for every stock-request write (and unit-member assignment):
-- the request hash must match on a retry after a lost reply, or the command is an idempotency_collision.
CREATE TABLE medicuria_operations.stock_request_commands(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 actor_id uuid NOT NULL, command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 request_no varchar(16),
 action varchar(32) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id)
);

-- Seed the drawn departments for every cell/facility already known, with no members (see header).
INSERT INTO medicuria_operations.stock_request_units(cell_id,facility_id,unit_code,name_en,name_fr,active)
SELECT g.cell_id,g.facility_id,u.unit_code,u.name_en,u.name_fr,true
FROM (SELECT DISTINCT cell_id,facility_id FROM medicuria_operations.workforce_grants) g
CROSS JOIN (VALUES
 ('PHARMACY','Pharmacy','Pharmacie'),
 ('LABORATORY','Laboratory','Laboratoire'),
 ('NURSING_WARD','Nursing ward','Service infirmier'),
 ('OUTPATIENTS','Outpatients / doctor','Consultations externes / médecin'),
 ('RECEPTION','Reception','Accueil'),
 ('CASHIER','Cashier','Caisse')) AS u(unit_code,name_en,name_fr)
ON CONFLICT DO NOTHING;

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stock_request_units','stock_request_unit_members','stock_request_counters',
   'stock_requests','stock_request_lines','stock_request_picks','stock_request_events','stock_request_commands']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_request_units TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_request_unit_members TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_request_counters TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_requests TO medicuria_operations_runtime;
-- DELETE on lines only: saving a draft replaces its lines inside the request transaction (scoped by RLS).
GRANT SELECT,INSERT,UPDATE,DELETE ON medicuria_operations.stock_request_lines TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_request_picks TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stock_request_events TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stock_request_commands TO medicuria_operations_runtime;
COMMIT;
