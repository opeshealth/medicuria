-- MEDICURIA V482 - M04 ward setup: ward number, floor, wing and an approved nursing round frequency on the ward record.
-- Until now the beds service stored only the ward code and name, so the bed board and the nursing home invented a ward number, floor,
-- wing and a two-hour round frequency in the browser. Hospital setup lives in the admin panel, never in code: all four columns are
-- nullable and have NO default; a value that was not set up is returned as null and the screens leave it out.
--
-- floor_label, wing_label, ward_number: plain administrative fields, written by a person holding bed:manage (ward create or edit).
-- round_frequency_hours: clinical (nursing care policy). It is never written directly: one person proposes a value
-- (ward_round_frequency_proposals, status PROPOSED) and a DIFFERENT person confirms it; only a confirmed proposal may be applied,
-- and the ward row names the proposal it came from (round_frequency_proposal_id), checked by a trigger. Same maker-checker shape as
-- encounter_outcomes (V041): one live proposal per ward, confirmed_by <> proposed_by enforced by the database, a settled proposal is final.
-- Additive only. Authority-free like V024 and V481: the runtime policies and grants are in db/runtime-authority/R482.
BEGIN;
ALTER TABLE public.ward_units
    ADD COLUMN floor_label text CHECK (floor_label IS NULL OR length(btrim(floor_label)) BETWEEN 1 AND 40),
    ADD COLUMN wing_label text CHECK (wing_label IS NULL OR length(btrim(wing_label)) BETWEEN 1 AND 60),
    ADD COLUMN ward_number text CHECK (ward_number IS NULL OR ward_number ~ '^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,15}$'),
    ADD COLUMN round_frequency_hours smallint CHECK (round_frequency_hours IS NULL OR round_frequency_hours BETWEEN 1 AND 24),
    ADD COLUMN round_frequency_proposal_id uuid;
ALTER TABLE public.ward_units
    ADD CONSTRAINT ward_units_round_frequency_has_source CHECK ((round_frequency_hours IS NULL) = (round_frequency_proposal_id IS NULL));

CREATE TABLE public.ward_round_frequency_proposals (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    proposal_id uuid NOT NULL,
    ward_id uuid NOT NULL,
    hours smallint NOT NULL CHECK (hours BETWEEN 1 AND 24),
    reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
    status text NOT NULL CHECK (status IN ('PROPOSED','CONFIRMED','WITHDRAWN')),
    propose_command_id uuid NOT NULL,
    proposed_by uuid NOT NULL,
    proposed_at timestamptz NOT NULL,
    confirm_command_id uuid,
    confirmed_by uuid,
    confirmed_at timestamptz,
    withdrawn_by uuid,
    withdrawn_at timestamptz,
    PRIMARY KEY (tenant_id, facility_id, proposal_id),
    UNIQUE (tenant_id, facility_id, propose_command_id),
    UNIQUE (tenant_id, facility_id, confirm_command_id),
    FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES public.ward_units(tenant_id, facility_id, ward_id),
    CHECK ((status = 'CONFIRMED') = (confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL AND confirm_command_id IS NOT NULL)),
    CHECK ((status = 'WITHDRAWN') = (withdrawn_at IS NOT NULL AND withdrawn_by IS NOT NULL)),
    CHECK (confirmed_by IS NULL OR confirmed_by <> proposed_by)
);
-- one open proposal per ward; confirmed and withdrawn proposals stay as the history
CREATE UNIQUE INDEX ward_round_frequency_one_open ON public.ward_round_frequency_proposals(tenant_id, facility_id, ward_id) WHERE status = 'PROPOSED';
ALTER TABLE public.ward_units
    ADD CONSTRAINT ward_units_round_frequency_proposal_fk FOREIGN KEY (tenant_id, facility_id, round_frequency_proposal_id)
    REFERENCES public.ward_round_frequency_proposals(tenant_id, facility_id, proposal_id);

ALTER TABLE public.ward_round_frequency_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ward_round_frequency_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ward_round_frequency_proposals FROM PUBLIC;

CREATE FUNCTION public.ward_round_frequency_proposals_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'round frequency proposals are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'PROPOSED' THEN RAISE EXCEPTION 'a confirmed or withdrawn proposal is final' USING ERRCODE = '23514'; END IF;
 IF NEW.tenant_id <> OLD.tenant_id OR NEW.facility_id <> OLD.facility_id OR NEW.proposal_id <> OLD.proposal_id OR NEW.ward_id <> OLD.ward_id
    OR NEW.hours <> OLD.hours OR NEW.reason <> OLD.reason OR NEW.propose_command_id <> OLD.propose_command_id
    OR NEW.proposed_by <> OLD.proposed_by OR NEW.proposed_at <> OLD.proposed_at THEN
  RAISE EXCEPTION 'proposal identity is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER ward_round_frequency_proposals_guard BEFORE UPDATE OR DELETE ON public.ward_round_frequency_proposals
    FOR EACH ROW EXECUTE FUNCTION public.ward_round_frequency_proposals_guard();

-- The ward's round frequency may only be set from a CONFIRMED proposal for the same ward and the same number of hours.
CREATE FUNCTION public.ward_units_round_frequency_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.round_frequency_proposal_id IS NOT NULL
    AND (TG_OP = 'INSERT' OR NEW.round_frequency_proposal_id IS DISTINCT FROM OLD.round_frequency_proposal_id
         OR NEW.round_frequency_hours IS DISTINCT FROM OLD.round_frequency_hours) THEN
  IF NOT EXISTS (SELECT 1 FROM public.ward_round_frequency_proposals p
                  WHERE p.tenant_id = NEW.tenant_id AND p.facility_id = NEW.facility_id AND p.proposal_id = NEW.round_frequency_proposal_id
                    AND p.ward_id = NEW.ward_id AND p.hours = NEW.round_frequency_hours AND p.status = 'CONFIRMED') THEN
   RAISE EXCEPTION 'a round frequency needs a confirmed proposal for this ward' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER ward_units_round_frequency_guard BEFORE INSERT OR UPDATE ON public.ward_units
    FOR EACH ROW EXECUTE FUNCTION public.ward_units_round_frequency_guard();
COMMIT;
