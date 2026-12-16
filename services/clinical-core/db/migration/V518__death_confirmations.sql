-- V518: a doctor's signed death confirmation (drawn in 2-doctor.html "Death record"): identity checked,
-- patient examined, no signs of life, direct/due-to/underlying causes, manner, family told and next steps,
-- and the witness who was present. Append-only; signing frees the encounter's bed in the same transaction
-- (AdtWorkflowJdbc.confirmDeath). Mortuary intake still needs its own independent authority proofs (M27);
-- this record is the clinical confirmation those proofs may later reference.
BEGIN;

CREATE TABLE death_confirmations(
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 confirmation_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 confirmed_by uuid NOT NULL,
 confirmed_at timestamptz NOT NULL,
 identity_confirmed boolean NOT NULL CHECK(identity_confirmed),
 examined_by_confirmer boolean NOT NULL CHECK(examined_by_confirmer),
 no_signs_of_life boolean NOT NULL CHECK(no_signs_of_life),
 cause_direct varchar(500) NOT NULL CHECK(length(btrim(cause_direct))>=1),
 cause_due_to varchar(500),
 cause_underlying varchar(500),
 manner_code varchar(10) NOT NULL CHECK(manner_code IN('NATURAL','ACCIDENT','VIOLENCE','UNKNOWN')),
 family_told boolean NOT NULL DEFAULT false,
 family_next_steps varchar(1000),
 witness_name varchar(160) NOT NULL CHECK(length(btrim(witness_name))>=2),
 content_digest text NOT NULL,
 PRIMARY KEY(tenant_id,facility_id,confirmation_id),
 UNIQUE(tenant_id,facility_id,command_id)
);

CREATE FUNCTION death_confirmations_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 RAISE EXCEPTION 'death_confirmations_append_only';
END $g$;
CREATE TRIGGER death_confirmations_append_only BEFORE UPDATE OR DELETE ON death_confirmations
 FOR EACH ROW EXECUTE FUNCTION death_confirmations_guard();
REVOKE ALL ON FUNCTION death_confirmations_guard() FROM PUBLIC;

COMMIT;
