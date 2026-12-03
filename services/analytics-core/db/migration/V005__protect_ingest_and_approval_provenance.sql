-- Keep approved identity and event receipt provenance immutable with the evidence.
CREATE OR REPLACE FUNCTION medicuria_analytics.protect_definition() RETURNS trigger
 LANGUAGE plpgsql AS $definition$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'm28_immutable_record: definitions are never deleted'
   USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'DRAFT' AND to_jsonb(NEW)-'status'-'version'
    IS DISTINCT FROM to_jsonb(OLD)-'status'-'version' THEN
  RAISE EXCEPTION 'm28_immutable_record: approved definition and approval evidence are fixed'
   USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.status<>OLD.status AND NOT (
  (OLD.status='DRAFT' AND NEW.status IN ('APPROVED','REJECTED'))
  OR (OLD.status='APPROVED' AND NEW.status='RETIRED')
 ) THEN
  RAISE EXCEPTION 'm28_invalid_transition: % -> %',OLD.status,NEW.status
   USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END
$definition$;

CREATE OR REPLACE FUNCTION medicuria_analytics.protect_event() RETURNS trigger
 LANGUAGE plpgsql AS $event$
BEGIN
 IF TG_OP='DELETE'
  OR to_jsonb(NEW)-'status'-'problems'-'retry_count'
     IS DISTINCT FROM to_jsonb(OLD)-'status'-'problems'-'retry_count'
  OR (OLD.status IN ('APPLIED','SUPERSEDED','DISCARDED')
   AND NEW.status IS DISTINCT FROM OLD.status
   AND NOT (OLD.status='APPLIED' AND NEW.status='SUPERSEDED')) THEN
  RAISE EXCEPTION 'm28_immutable_record: ingested events are evidence'
   USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END
$event$;
