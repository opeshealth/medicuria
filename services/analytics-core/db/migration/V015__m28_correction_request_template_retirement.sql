-- Drawing 18 (statistics): "Ask for correction" moves a data check from OPEN to SENT with its reason, and "Retire" takes a report form
-- version out of use with its reason. Templates stay immutable; a retirement is its own append-only row.
BEGIN;

ALTER TABLE medicuria_analytics.stat_corrections
 ADD COLUMN sent_by uuid, ADD COLUMN sent_at timestamptz, ADD COLUMN sent_reason varchar(500);
ALTER TABLE medicuria_analytics.stat_corrections DROP CONSTRAINT IF EXISTS stat_corrections_status_check;
ALTER TABLE medicuria_analytics.stat_corrections DROP CONSTRAINT stat_correction_closed;
ALTER TABLE medicuria_analytics.stat_corrections
 ADD CONSTRAINT stat_corrections_status_check CHECK(status IN('OPEN','SENT','RESOLVED','WITHDRAWN')),
 ADD CONSTRAINT stat_correction_closed CHECK((status IN('OPEN','SENT'))=(resolved_by IS NULL) AND (resolved_by IS NULL)=(resolved_at IS NULL)
   AND (status IN('OPEN','SENT'))=(resolution IS NULL) AND (resolution IS NULL OR length(btrim(resolution))>0)),
 ADD CONSTRAINT stat_correction_sent CHECK((sent_by IS NULL)=(sent_at IS NULL) AND (sent_by IS NULL)=(sent_reason IS NULL)
   AND (sent_reason IS NULL OR length(btrim(sent_reason))>0) AND (status<>'SENT' OR sent_by IS NOT NULL));

-- The V011 guard allowed only OPEN -> RESOLVED | WITHDRAWN; a request now also moves OPEN -> SENT once (only the sent columns change),
-- and an OPEN or SENT request closes once (only the closure columns change). Never deleted.
CREATE OR REPLACE FUNCTION medicuria_analytics.protect_stat_correction() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'm28_immutable_record: correction requests are never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm28_immutable_record: a correction request changes one version at a time' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status='OPEN' AND NEW.status='SENT' THEN
  IF to_jsonb(NEW)-'status'-'sent_by'-'sent_at'-'sent_reason'-'version' IS DISTINCT FROM to_jsonb(OLD)-'status'-'sent_by'-'sent_at'-'sent_reason'-'version' THEN
   RAISE EXCEPTION 'm28_immutable_record: sending a correction request changes only its sent details' USING ERRCODE='integrity_constraint_violation';
  END IF;
  RETURN NEW;
 END IF;
 IF OLD.status NOT IN('OPEN','SENT') OR NEW.status NOT IN('RESOLVED','WITHDRAWN')
    OR to_jsonb(NEW)-'status'-'resolved_by'-'resolved_at'-'resolution'-'version' IS DISTINCT FROM to_jsonb(OLD)-'status'-'resolved_by'-'resolved_at'-'resolution'-'version'
 THEN RAISE EXCEPTION 'm28_immutable_record: a correction request changes only by its one closure' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_analytics.protect_stat_correction() FROM PUBLIC;

CREATE TABLE medicuria_analytics.stat_template_retirements(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 template_id uuid NOT NULL UNIQUE,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>0),
 retired_by uuid NOT NULL, retired_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,template_id) REFERENCES medicuria_analytics.stat_templates(cell_id,facility_id,id));
CREATE INDEX stat_template_retirements_scope ON medicuria_analytics.stat_template_retirements (cell_id,facility_id,template_id);
CREATE TRIGGER stat_template_retirements_immutable BEFORE UPDATE OR DELETE ON medicuria_analytics.stat_template_retirements FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.forbid_mutation();
CREATE TRIGGER stat_template_retirements_no_truncate BEFORE TRUNCATE ON medicuria_analytics.stat_template_retirements FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.forbid_mutation();

ALTER TABLE medicuria_analytics.stat_template_retirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_analytics.stat_template_retirements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_analytics.stat_template_retirements FROM PUBLIC;
CREATE POLICY analytics_scoped_access ON medicuria_analytics.stat_template_retirements FOR ALL TO medicuria_analytics_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_analytics.stat_template_retirements TO medicuria_analytics_runtime;
SELECT medicuria_analytics_fence.m39_attach_cell_write_fence();
COMMIT;
