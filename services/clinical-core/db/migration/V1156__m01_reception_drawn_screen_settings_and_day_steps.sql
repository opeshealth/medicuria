-- MEDICURIA V1156: the reception desk settings that let each hospital choose between the reception drawing and the extra functions the
-- built pages have (M01-S01), and the per-person, per-day "Mark done" record of My workday.
-- 1. patient_reception_settings: fifteen more columns, stored as new versions like V1148/V1150/V1151. Defaults follow the drawing
--    (docs/drawings/4-reception.html); emergency_mark is the one exception: the red Emergency mark is a patient-safety cue, so it is SHOWN
--    unless an administrator hides it. Existing versions keep the defaults, and the previous version of the service keeps working.
--    The append-only trigger (V1148) does not fire for ADD COLUMN; new versions are still only inserted.
-- 2. patient_reception_day_steps: one row per person, hospital day and step of the day plan. Rows are only ever added; the row is the
--    audit record (who, when, which step in which words, which settings version) and its outbox event is written in the same transaction.
-- The length and format bounds are safety ceilings, not hospital choices.
BEGIN;
ALTER TABLE patient_reception_settings
 ADD COLUMN no_answer_button text NOT NULL DEFAULT 'HIDDEN' CHECK (no_answer_button IN ('SHOWN','HIDDEN')),
 ADD COLUMN panel_visit_type text NOT NULL DEFAULT 'HIDDEN' CHECK (panel_visit_type IN ('SHOWN','HIDDEN')),
 ADD COLUMN emergency_mark text NOT NULL DEFAULT 'SHOWN' CHECK (emergency_mark IN ('SHOWN','HIDDEN')),
 ADD COLUMN review_question_row text NOT NULL DEFAULT 'HIDDEN' CHECK (review_question_row IN ('SHOWN','HIDDEN')),
 ADD COLUMN phone_point_picker text NOT NULL DEFAULT 'HIDDEN' CHECK (phone_point_picker IN ('SHOWN','HIDDEN')),
 ADD COLUMN team_view text NOT NULL DEFAULT 'DRAWN' CHECK (team_view IN ('DRAWN','EXTENDED')),
 ADD COLUMN consent_reminders_on_tasks text NOT NULL DEFAULT 'HIDDEN' CHECK (consent_reminders_on_tasks IN ('SHOWN','HIDDEN')),
 -- Empty: no default chosen, and the Add a task form asks for the department and the kind.
 ADD COLUMN default_task_ward text NOT NULL DEFAULT ''
  CHECK (default_task_ward ~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$'),
 ADD COLUMN default_task_kind text NOT NULL DEFAULT '' CHECK (default_task_kind ~ '^([A-Za-z0-9][A-Za-z0-9._-]{0,63})?$'),
 -- Empty: Messages offers no records office.
 ADD COLUMN records_office_role text NOT NULL DEFAULT 'RECORDS_OFFICE' CHECK (records_office_role ~ '^([A-Z][A-Z0-9_]{2,63})?$'),
 ADD COLUMN appointment_preparation_fr text NOT NULL DEFAULT 'Venez 15 minutes avant avec une pièce d’identité et votre carte d’assurance.'
  CHECK (length(btrim(appointment_preparation_fr)) BETWEEN 1 AND 300),
 ADD COLUMN appointment_preparation_en text NOT NULL DEFAULT 'Come 15 minutes early with an identity document and your insurance card.'
  CHECK (length(btrim(appointment_preparation_en)) BETWEEN 1 AND 300),
 -- One step per line: HH:MM|English|French.
 ADD COLUMN day_plan text NOT NULL DEFAULT E'07:00|Open the desk and check-in points|Ouvrir le guichet et les points d’enregistrement\n07:05|Read the night handover|Lire la transmission de nuit\n08:00|Arrivals and registration|Arrivées et enregistrement\n12:30|Break|Pause\n14:45|Hand over to the afternoon shift|Transmettre à l’équipe de l’après-midi'
  CHECK (length(day_plan) BETWEEN 9 AND 4000 AND day_plan ~ E'^(([01][0-9]|2[0-3]):[0-5][0-9][|][^|\n]+[|][^|\n]+(\n|$))+$'),
 ADD COLUMN workday_gate_scan text NOT NULL DEFAULT 'OFF' CHECK (workday_gate_scan IN ('ON','OFF')),
 ADD COLUMN installation_type text NOT NULL DEFAULT 'ON_PREMISES' CHECK (installation_type IN ('ON_PREMISES','HOSTED'));

CREATE TABLE patient_reception_day_steps (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 step_id uuid NOT NULL,
 command_id uuid NOT NULL,
 -- The person who did the step; a person writes only their own rows (R1156).
 actor_id uuid NOT NULL,
 -- The hospital's own calendar day, worked out by the service, never sent by the browser.
 work_date date NOT NULL,
 step_time text NOT NULL CHECK (step_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 -- The words of the step as they stood when it was marked done, so a later change of the plan does not rewrite the past.
 step_en text NOT NULL CHECK (length(btrim(step_en)) BETWEEN 1 AND 80),
 step_fr text NOT NULL CHECK (length(btrim(step_fr)) BETWEEN 1 AND 80),
 settings_version bigint NOT NULL CHECK (settings_version >= 0),
 done_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, step_id),
 UNIQUE (tenant_id, facility_id, command_id),
 -- A step is done once per person and day, however often the button is pressed.
 UNIQUE (tenant_id, facility_id, actor_id, work_date, step_time),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TRIGGER patient_reception_day_steps_append_only BEFORE UPDATE OR DELETE ON patient_reception_day_steps FOR EACH ROW EXECUTE FUNCTION patient_identity_append_only();
ALTER TABLE patient_reception_day_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_reception_day_steps FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_reception_day_steps FROM PUBLIC;
-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1155.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
