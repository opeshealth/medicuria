-- MEDICURIA V503 - hospital setting: does a second clinician have to set the triage priority?
-- Owner decision 2026-12-12 (shortest real path, extra approvals are hospital settings): off by default, so the nurse who signs the
-- triage assessment may also set its priority. A hospital that wants the second-clinician check switches it on in the admin panel.
-- An emergency (emergency intake, EMERGENCY first look or an open escalation) is never held, whatever this setting says.
-- The column joins the existing append-only, versioned order-flow settings (V498): each change is a new version with author, time and reason.
ALTER TABLE clinical_order_flow_settings ADD COLUMN triage_priority_second_check boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN clinical_order_flow_settings.triage_priority_second_check IS
 'true: the clinician who signed a triage assessment may not also set its priority (maker-checker); false (default): the signer may.';
