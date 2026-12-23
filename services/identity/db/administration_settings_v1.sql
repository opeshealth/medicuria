-- MEDICURIA M33 -- two values of the administrator's settings page take effect: how long an emergency access lasts, and how often all access is
-- reviewed. ADDITIVE; requires break_glass_request_by_job_v1.sql and break_glass_review_notice_v1.sql. Re-appliable. Seeds nothing.
-- The page and its second person are in the sign-in database (medicuria_signin.admin_settings). The sign-in service copies the approved values
-- here (set_administration_settings); nothing else writes them. Without a copy an access lasts 30 minutes and no review is announced.
-- An emergency access keeps the length it started with: it is stamped on the grant and checked by the table, and it is still never extended.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.emergency_review_notices(uuid)') IS NULL THEN RAISE EXCEPTION 'apply break_glass_review_notice_v1.sql first'; END IF;
END $g$;
CREATE TABLE IF NOT EXISTS medicuria_identity.administration_settings(
 cell_id uuid PRIMARY KEY,
 emergency_access_minutes integer NOT NULL DEFAULT 30 CHECK(emergency_access_minutes BETWEEN 5 AND 1440),
 access_review_months integer NOT NULL DEFAULT 6 CHECK(access_review_months BETWEEN 1 AND 24),
 -- The months are counted from here: the day this was installed, then the day of each announcement.
 access_review_from timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON medicuria_identity.administration_settings FROM PUBLIC;
ALTER TABLE medicuria_identity.administration_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_identity.administration_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS m33_cell_scope ON medicuria_identity.administration_settings;
CREATE POLICY m33_cell_scope ON medicuria_identity.administration_settings USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid);

-- Called by the sign-in service with the approved values. Says whether anything changed.
CREATE OR REPLACE FUNCTION medicuria_identity.set_administration_settings(p_cell uuid,p_minutes integer,p_months integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_changed boolean;
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 INSERT INTO medicuria_identity.administration_settings AS s(cell_id,emergency_access_minutes,access_review_months) VALUES(p_cell,p_minutes,p_months)
  ON CONFLICT(cell_id) DO UPDATE SET emergency_access_minutes=EXCLUDED.emergency_access_minutes,access_review_months=EXCLUDED.access_review_months
  WHERE (s.emergency_access_minutes,s.access_review_months) IS DISTINCT FROM (EXCLUDED.emergency_access_minutes,EXCLUDED.access_review_months)
  RETURNING true INTO v_changed;
 RETURN COALESCE(v_changed,false);
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.set_administration_settings(uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.set_administration_settings(uuid,integer,integer) TO medicuria_identity_m33_screens_runtime;

-- 1. The length of an emergency access.
ALTER TABLE medicuria_identity.break_glass_grants ADD COLUMN IF NOT EXISTS duration_minutes integer NOT NULL DEFAULT 30 CHECK(duration_minutes BETWEEN 5 AND 1440);
DO $c$ DECLARE v_name text; BEGIN
 FOR v_name IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_identity.break_glass_grants'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%expires_at%granted_at%' LOOP
  EXECUTE format('ALTER TABLE medicuria_identity.break_glass_grants DROP CONSTRAINT %I',v_name);
 END LOOP;
END $c$;
ALTER TABLE medicuria_identity.break_glass_grants ADD CONSTRAINT break_glass_grants_length CHECK(expires_at=granted_at+make_interval(mins=>duration_minutes));

-- As in break_glass_v1.sql, with the hospital's length instead of 30 minutes.
CREATE OR REPLACE FUNCTION medicuria_identity.request_break_glass(p_grant uuid,p_cell uuid,p_fac uuid,p_actor uuid,
 p_perms text[],p_reason text,p_resource_ref text DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql AS $$
DECLARE v_old medicuria_identity.break_glass_grants; v_now timestamptz:=clock_timestamp(); v_minutes integer;
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.bg_assert_authority(p_cell,p_fac,p_actor,'REQUEST');
 PERFORM pg_advisory_xact_lock(hashtextextended('m33bgactor:'||p_cell::text||p_actor::text,0));
 SELECT * INTO v_old FROM medicuria_identity.break_glass_grants WHERE grant_id=p_grant;
 IF FOUND THEN
  IF v_old.cell_id=p_cell AND v_old.facility_id=p_fac AND v_old.actor_id=p_actor AND v_old.permissions=p_perms
   AND v_old.reason=p_reason AND v_old.resource_ref IS NOT DISTINCT FROM p_resource_ref THEN RETURN v_old.expires_at; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505';
 END IF;
 IF p_reason IS NULL OR btrim(p_reason)='' THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='23514'; END IF;
 IF p_perms IS NULL OR COALESCE(array_length(p_perms,1),0)<1 THEN RAISE EXCEPTION 'SCOPE_REQUIRED' USING ERRCODE='23514'; END IF;
 IF (SELECT count(DISTINCT x) FROM unnest(p_perms) x)<>array_length(p_perms,1) THEN
  RAISE EXCEPTION 'DUPLICATE_PERMISSION' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_perms) AS x(p) WHERE x.p IS NULL OR NOT EXISTS(
   SELECT 1 FROM medicuria_identity.bg_eligible_permissions e WHERE e.cell_id=p_cell AND e.permission=x.p AND e.active)) THEN
  RAISE EXCEPTION 'PERMISSION_NOT_ELIGIBLE' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_identity.break_glass_grants g WHERE g.cell_id=p_cell AND g.facility_id=p_fac
   AND g.actor_id=p_actor AND g.revoked_at IS NULL AND g.expires_at>v_now) THEN
  RAISE EXCEPTION 'ACTIVE_GRANT_EXISTS: a break-glass grant cannot be extended or stacked' USING ERRCODE='55000'; END IF;
 v_minutes:=COALESCE((SELECT s.emergency_access_minutes FROM medicuria_identity.administration_settings s WHERE s.cell_id=p_cell),30);
 INSERT INTO medicuria_identity.break_glass_grants(grant_id,cell_id,facility_id,actor_id,permissions,resource_ref,reason,granted_at,expires_at,duration_minutes)
  VALUES(p_grant,p_cell,p_fac,p_actor,p_perms,p_resource_ref,p_reason,v_now,v_now+make_interval(mins=>v_minutes),v_minutes);
 PERFORM medicuria_identity.bg_append_audit(p_cell,'BG_REQUESTED',p_grant,p_fac,p_actor,p_actor);
 RETURN v_now+make_interval(mins=>v_minutes);
END $$;
ALTER FUNCTION medicuria_identity.request_break_glass(uuid,uuid,uuid,uuid,text[],text,text) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
REVOKE ALL ON FUNCTION medicuria_identity.request_break_glass(uuid,uuid,uuid,uuid,text[],text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.request_break_glass(uuid,uuid,uuid,uuid,text[],text,text) TO medicuria_identity_break_glass_runtime;

-- 2. The review of all access. When the months have passed, everyone who may ask for access changes (the administrators who start a review) gets one
-- message (staff_notices, kind ACCESS_REVIEW), and the count starts again. Nobody loses an access by it.
ALTER TABLE medicuria_identity.staff_notices DROP CONSTRAINT IF EXISTS staff_notices_kind_check;
ALTER TABLE medicuria_identity.staff_notices ADD CONSTRAINT staff_notices_kind_check CHECK(kind IN('REQUEST','DECISION','ENDED','EMERGENCY_REVIEW','ACCESS_REVIEW'));
ALTER TABLE medicuria_identity.staff_notices DROP CONSTRAINT IF EXISTS staff_notices_about_an_account;
ALTER TABLE medicuria_identity.staff_notices ADD CONSTRAINT staff_notices_about_an_account CHECK(account_id IS NOT NULL OR kind IN('EMERGENCY_REVIEW','ACCESS_REVIEW'));

-- INTERNAL, called by staff_notices_lease in its transaction.
CREATE OR REPLACE FUNCTION medicuria_identity.access_review_notices(p_cell uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE s medicuria_identity.administration_settings; d record; v_event uuid; v_told boolean:=false;
BEGIN
 SELECT * INTO s FROM medicuria_identity.administration_settings WHERE cell_id=p_cell AND access_review_from+make_interval(months=>access_review_months)<=clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 FOR d IN
  SELECT a.facility_id,a.admin_id AS who FROM medicuria_identity.admin_authorities a
   WHERE a.cell_id=p_cell AND a.can_request AND a.active AND a.valid_until>clock_timestamp()
    AND NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts w WHERE w.cell_id=p_cell AND w.facility_id=a.facility_id AND w.subject_id=a.admin_id
     AND (w.status<>'ACTIVE' OR w.expires_at<=clock_timestamp()))
  UNION
  SELECT w.facility_id,w.subject_id FROM medicuria_identity.workforce_accounts w
   WHERE w.cell_id=p_cell AND medicuria_identity.staff_job_authority(p_cell,w.facility_id,w.subject_id,'m33:grant_request')
 LOOP
  v_event:=md5('access-review|'||p_cell||'|'||d.facility_id||'|'||s.access_review_from)::uuid;
  INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
   VALUES(v_event,p_cell,d.facility_id,'ACCESS_REVIEW_DUE',d.facility_id,jsonb_build_object('months',s.access_review_months)) ON CONFLICT(event_id) DO NOTHING;
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   VALUES(v_event,p_cell,d.facility_id,NULL,'ACCESS_REVIEW',d.who,d.who,jsonb_build_object('request','DUE','reason',s.access_review_months::text))
   ON CONFLICT(event_id,recipient) DO NOTHING;
  v_told:=true;
 END LOOP;
 -- Without anybody to tell, it stays due.
 IF v_told THEN UPDATE medicuria_identity.administration_settings SET access_review_from=clock_timestamp() WHERE cell_id=p_cell; END IF;
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.access_review_notices(uuid) FROM PUBLIC;

-- As in break_glass_review_notice_v1.sql, with the review of all access.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_notices_lease(p_cell uuid,p_limit integer,p_lease integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_ids uuid[];
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33notices:'||p_cell::text,0));
 PERFORM medicuria_identity.emergency_review_notices(p_cell);
 PERFORM medicuria_identity.access_review_notices(p_cell);
 UPDATE medicuria_identity.staff_notices n SET message_id=g.first FROM (
   SELECT notice_id,first_value(notice_id) OVER (PARTITION BY facility_id,recipient,CASE WHEN kind<>'EMERGENCY_REVIEW' THEN sender END,kind,facts->>'request',
     CASE WHEN facts->>'outcome' IN('REFUSED','ENDED') THEN notice_id END
     ORDER BY created_at,notice_id) AS first FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND status='PENDING' AND message_id IS NULL) g
  WHERE g.notice_id=n.notice_id;
 SELECT array_agg(m) INTO v_ids FROM (SELECT message_id AS m FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND status='PENDING' AND next_attempt_at<=clock_timestamp()
  GROUP BY message_id ORDER BY min(created_at) LIMIT LEAST(GREATEST(p_limit,1),100)) x;
 UPDATE medicuria_identity.staff_notices SET next_attempt_at=clock_timestamp()+make_interval(secs=>p_lease) WHERE cell_id=p_cell AND message_id=ANY(v_ids);
 RETURN COALESCE((SELECT jsonb_agg(m.o) FROM (SELECT jsonb_build_object('message',message_id,'facility',min(facility_id::text),'recipient',min(recipient::text),'kind',min(kind),
   'account',min(account_id::text),'count',count(*),'facts',(jsonb_agg(facts ORDER BY created_at,notice_id))) AS o
  FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND message_id=ANY(v_ids) GROUP BY message_id) m),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_notices_lease(uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.staff_notices_lease(uuid,integer,integer) TO medicuria_identity_m33_screens_runtime;
COMMIT;
