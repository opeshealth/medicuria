-- MEDICURIA M33 additive: one act names who stands in for the hospital director, in every service at once (owner, 28 December 2026).
-- Apply after emergency_access_reviewers_v1.sql, as the same owner. Re-appliable. Names nobody and gives nobody a right by itself.
-- Undo: services/identity/undo/U_director_stand_in_v1.sql.
--
-- One row here says who, which days, which decisions and why. The rights follow from it while the period runs: every service reads them where it
-- reads the rights of a job (staff_audience_rights, the workforce grant), so there is no second record in another service that could be missing.
-- * Only the decisions that were picked, and only what the hospital's own director job holds today (job_audience_access, role_profiles).
-- * A right that stands in no decision below is never handed over: managing accounts and access, the director's own mark (gov:director), naming a stand-in.
-- * The person keeps their own job and must have one that runs; the stand-in only adds to it.
-- * Human Resources get two marks instead of the director's wide rights, and work out the rest themselves (hr-payroll-core V1572).
-- * Messages and the release of a patient who cannot pay follow the picked decisions too (stand_in_holders); nothing else of the director's goes along.
-- Never a setting: nobody names, confirms or extends it for themselves, also not by way of a person they named; two people never take the same decision on the same day; a row is never deleted.
-- Settings of the hospital (director_stand_in_settings, every change is a new row): who may name, longest period, which decisions, second person.
-- The earlier tables (medicuria_hr.director_stand_ins, medicuria_operations.gov_delegations) keep working for the rows they hold.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.bg_reviews_by_job(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply emergency_access_reviewers_v1.sql first'; END IF;
 IF to_regprocedure('medicuria_identity.staff_current_jobs(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply staff_current_jobs_v1.sql first'; END IF;
END $g$;

-- ---- what can be handed over ---------------------------------------------------------------------------------------------------
-- The decisions, in the order the form shows them.
CREATE OR REPLACE FUNCTION medicuria_identity.director_decisions() RETURNS TABLE(n integer,code text,name_en text,name_fr text) LANGUAGE sql IMMUTABLE AS $$
 VALUES(1,'STAFF_CHANGES','Staff changes','Changements de personnel'),(2,'LEAVE','Leave','Congés'),
  (3,'RECRUITMENT','Recruitment and requests of staff','Recrutement et demandes du personnel'),(4,'PAYROLL','Payroll','Paie'),
  (5,'PURCHASES','Purchases','Achats'),(6,'STOCK','Stock to destroy','Stocks à détruire'),
  (7,'PRICES_REFUNDS','Prices, refunds and discounts','Prix, remboursements et remises'),(8,'RELEASE_UNPAID','Release of a patient who cannot pay','Sortie d''un patient qui ne peut pas payer'),
  (9,'BUDGETS','Budgets and the director''s account','Budgets et compte du directeur'),(10,'COMPLAINTS','Complaints and actions','Plaintes et actions'),(11,'INCIDENTS','Incidents','Incidents'),
  (12,'MEDICINES','Pharmacy requests and medicine rules','Demandes de la pharmacie et règles des médicaments'),
  (13,'CLINICAL_RULES','Care, laboratory and imaging rules','Règles de soins, de laboratoire et d''imagerie'),
  (14,'INSURANCE','Insurers','Assureurs'),(15,'PROGRAMMES','Health programmes','Programmes de santé'),(16,'REPORTS','Reports and statistics','Rapports et statistiques'),
  (17,'HOSPITAL_RULES','Changes of the hospital''s settings that wait','Changements des réglages de l''hôpital en attente'),(18,'EMERGENCY','Declaring an emergency','Déclaration d''une urgence'),
  (19,'EMERGENCY_ACCESS','Review of emergency access','Examen des accès d''urgence'),(20,'SYSTEMS','Connections, releases and backups','Connexions, mises à jour et sauvegardes')
$$;
-- The rights of each decision, with the reading it needs. RELEASE_UNPAID has no right of its own: billing asks who holds the job (stand_in_holders). tests/director_stand_in_rights.test.mjs compares this list with the director's job.
CREATE OR REPLACE FUNCTION medicuria_identity.director_decision_rights() RETURNS TABLE(code text,permission text) LANGUAGE sql IMMUTABLE AS $$
 SELECT d.code,p FROM (VALUES
  ('RECRUITMENT',ARRAY['m24:recruitment_decide','m24:self_request_decide','m24:staff_read']),
  ('PAYROLL',ARRAY['m24:payroll_approve','m24:payment_confirm','m24:payroll_read','m24:comp_read','m24:staff_read']),
  ('PURCHASES',ARRAY['m21:approve','m21:second_signature','m21:read']),
  ('STOCK',ARRAY['m22:disposal_approve','m22:read']),
  ('PRICES_REFUNDS',ARRAY['m19:price_approve','m19:refund_approve','m19:discount_approve','m19:coverage_approve','m19:read','m19:config_read','m19:lab_price_read','m19:medicine_price_read']),
  ('RELEASE_UNPAID',ARRAY['m19:read']),
  ('BUDGETS',ARRAY['gov:budget_manage','gov:account_confirm','gov:account_read','gov:read']),
  ('COMPLAINTS',ARRAY['gov:complaints_manage','gov:actions_manage','gov:read']),
  ('INCIDENTS',ARRAY['incident:manage','incident:read','incident:read_unit']),
  ('MEDICINES',ARRAY['pharmacy.admin_request.handle','pharmacy.config.review','pharmacy.read','medication:config:approve','medication:policy:approve']),
  ('CLINICAL_RULES',ARRAY['safety:config:approve','triage:policy_review','triage:policy_read','observation:policy_review','observation:policy_read','nursing_policy:review','nursing_policy:read',
    'lab:config_review','imaging:settings_approve','bed:round_frequency:approve','patient:attribute-code-decide','m30:governance_decide_director','m30:governance_read','m17:approve_config','m17:read']),
  ('INSURANCE',ARRAY['m20:payer_activate','m20:read','m20:cover_read']),
  ('PROGRAMMES',ARRAY['programmes:inbox:read','programmes:inbox:billing','programmes:inbox:policy','programmes:inbox:surveillance','programmes:policy:read','programmes:surveillance:read',
    'programmes:finance:read','programmes:coverage:read']),
  ('REPORTS',ARRAY['m28:report_approve','m28:stat_approve','m28:metric_approve','m28:policy_approve','m28:export_approve','m28:report_read','m28:stat_read','m28:read_operations','m28:read_financial']),
  ('HOSPITAL_RULES',ARRAY['m29:review','m29:publish','m29:rollback','m29:read','m14:configure_approve','m14:read','m15:policy_approve','m15:read','m18:portal_settings_approve','m18:read',
    'm19:config_approve','m19:config_read','m23:pm_approve','m23:read','m31:approve','m31:settings_approve','m31:read','m36:settings_decide','m36:read','m37:approve','m37:read']),
  ('EMERGENCY',ARRAY['m29:emergency_declare','m29:read']),
  ('EMERGENCY_ACCESS',ARRAY['identity:emergency_access_overview']),
  ('SYSTEMS',ARRAY['m35:api_publish','m35:app_review','m35:event_type_activate','m35:mapping_approve','m35:message_review','m35:partner_enable','m35:partner_suspend','m35:partner_verify','m35:replay_review','m35:read',
    'm38:contract_approve','m38:history_read','m38:sync_read','m39:config_approve','m39:migration_approve','m39:qualify_complete','m39:release_approve','m39:tenant_approve','m39:fleet_read','m39:route_read',
    'm40:policy_approve','m40:recovery_authorize','m40:reopen_approve','m40:restore_approve','m40:incident_verify','m40:backup_read','m40:recovery_read','m40:health_read'])) d(code,perms)
  CROSS JOIN LATERAL unnest(d.perms) p
$$;

-- ---- the hospital's settings ---------------------------------------------------------------------------------------------------
-- Every change is a new row, so the history stays. No row = the values of the first start.
CREATE TABLE IF NOT EXISTS medicuria_identity.director_stand_in_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, version integer NOT NULL CHECK(version>=1),
 namers text[] NOT NULL CHECK(cardinality(namers)>=1 AND namers <@ ARRAY['DIRECTOR','ADMINISTRATOR','HR','MEDICAL_DIRECTOR']),
 max_days integer NOT NULL CHECK(max_days BETWEEN 1 AND 366),
 decisions text[] NOT NULL CHECK(cardinality(decisions)>=1),
 second_person boolean NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason))>=5),
 changed_by uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version));
CREATE OR REPLACE FUNCTION medicuria_identity.director_stand_in_rules(p_cell uuid,p_fac uuid)
RETURNS TABLE(version integer,namers text[],max_days integer,decisions text[],second_person boolean) LANGUAGE sql STABLE AS $$
 SELECT * FROM (SELECT s.version,s.namers,s.max_days,s.decisions,s.second_person FROM medicuria_identity.director_stand_in_settings s
   WHERE s.cell_id=p_cell AND s.facility_id=p_fac
  UNION ALL SELECT 0,ARRAY['DIRECTOR','ADMINISTRATOR'],366,ARRAY(SELECT d.code FROM medicuria_identity.director_decisions() d ORDER BY d.n),false) x ORDER BY x.version DESC LIMIT 1
$$;

-- ---- who stands in -------------------------------------------------------------------------------------------------------------
-- The two rules of the hospital that the row was made under are stamped on it, and the database checks the row against them.
CREATE TABLE IF NOT EXISTS medicuria_identity.director_stand_ins(
 stand_in_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 actor_id uuid NOT NULL, account_id uuid NOT NULL REFERENCES medicuria_identity.staff_account_people(account_id),
 starts_on date NOT NULL, ends_on date NOT NULL, time_zone varchar(64) NOT NULL,
 -- The same days as moments of the hospital's clock: from the first midnight to the one after the last day.
 begins_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 decisions text[] NOT NULL CHECK(cardinality(decisions)>=1),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason))>=5),
 max_days integer NOT NULL, second_person boolean NOT NULL,
 status varchar(8) NOT NULL CHECK(status IN('WAITING','ACTIVE','REFUSED','ENDED')),
 command_id uuid NOT NULL, named_by uuid NOT NULL, named_as varchar(20) NOT NULL, named_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, note varchar(300),
 ended_by uuid, ended_at timestamptz,
 version integer NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,command_id),
 CONSTRAINT stand_in_not_self CHECK(actor_id<>named_by),
 CONSTRAINT stand_in_second_person CHECK(decided_by IS NULL OR (decided_by<>named_by AND decided_by<>actor_id)),
 CONSTRAINT stand_in_confirmed CHECK(status<>'ACTIVE' OR NOT second_person OR decided_by IS NOT NULL),
 CONSTRAINT stand_in_period CHECK(ends_on>=starts_on AND ends_on-starts_on+1<=max_days AND max_days<=366 AND ends_at>begins_at),
 CONSTRAINT stand_in_ended_whole CHECK((status='ENDED')=(ended_by IS NOT NULL) AND (ended_by IS NULL)=(ended_at IS NULL)));
CREATE INDEX IF NOT EXISTS director_stand_ins_person ON medicuria_identity.director_stand_ins(cell_id,facility_id,actor_id) WHERE status='ACTIVE';
CREATE INDEX IF NOT EXISTS director_stand_ins_account ON medicuria_identity.director_stand_ins(account_id);

-- What was named never changes; a row is only confirmed or refused, and ended, once. Two people never cover one decision on the same day.
CREATE OR REPLACE FUNCTION medicuria_identity.director_stand_in_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF to_jsonb(NEW)-ARRAY['status','decided_by','decided_at','note','ended_by','ended_at','version'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','decided_by','decided_at','note','ended_by','ended_at','version']
   OR NEW.version<>OLD.version+1 OR (OLD.status,NEW.status) NOT IN(('WAITING','ACTIVE'),('WAITING','REFUSED'),('WAITING','ENDED'),('ACTIVE','ENDED'))
   OR (OLD.decided_by IS NOT NULL AND NEW.decided_by IS DISTINCT FROM OLD.decided_by) THEN
   RAISE EXCEPTION 'INVALID_TRANSITION:STAND_IN' USING ERRCODE='55000'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.decisions IS DISTINCT FROM ARRAY(SELECT d.code FROM medicuria_identity.director_decisions() d WHERE d.code=ANY(NEW.decisions) ORDER BY d.n)
  OR NEW.begins_at<>NEW.starts_on::timestamp AT TIME ZONE NEW.time_zone OR NEW.ends_at<>(NEW.ends_on+1)::timestamp AT TIME ZONE NEW.time_zone THEN
  RAISE EXCEPTION 'INVALID_REQUEST:STAND_IN' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33standin:'||NEW.cell_id::text||':'||NEW.facility_id::text,0));
 IF EXISTS(SELECT 1 FROM medicuria_identity.director_stand_ins d WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.status IN('WAITING','ACTIVE')
   AND d.starts_on<=NEW.ends_on AND d.ends_on>=NEW.starts_on AND d.decisions && NEW.decisions) THEN
  RAISE EXCEPTION 'STAND_IN_OVERLAP' USING ERRCODE='23505'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS director_stand_ins_guard ON medicuria_identity.director_stand_ins;
CREATE TRIGGER director_stand_ins_guard BEFORE INSERT OR UPDATE ON medicuria_identity.director_stand_ins FOR EACH ROW EXECUTE FUNCTION medicuria_identity.director_stand_in_guard();
DROP TRIGGER IF EXISTS director_stand_ins_keep ON medicuria_identity.director_stand_ins;
CREATE TRIGGER director_stand_ins_keep BEFORE DELETE ON medicuria_identity.director_stand_ins FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33_lifecycle_immutable();
DROP TRIGGER IF EXISTS director_stand_in_settings_keep ON medicuria_identity.director_stand_in_settings;
CREATE TRIGGER director_stand_in_settings_keep BEFORE UPDATE OR DELETE ON medicuria_identity.director_stand_in_settings FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33_lifecycle_immutable();
DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['director_stand_ins','director_stand_in_settings'] LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33_cell_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33_cell_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;

-- ---- the rights, worked out at every reading ------------------------------------------------------------------------------------
-- The hospital may have said that the director's job and a job of this person never go together (job_conflicts).
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_conflict(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_identity.job_conflicts k JOIN medicuria_identity.staff_assignments a ON a.cell_id=k.cell_id AND a.facility_id=k.facility_id AND a.actor_id=p_actor AND a.status='ACTIVE' AND a.ends_at>clock_timestamp()
   AND a.profile_code=CASE 'JOB_HOSPITAL_DIRECTOR' WHEN k.profile_a THEN k.profile_b WHEN k.profile_b THEN k.profile_a END WHERE k.cell_id=p_cell AND k.facility_id=p_fac AND k.active)
$$;
-- The confirmed periods of this person that run at this moment. Without a running job of their own, or with one that may not go together with the
-- director's (also when they got it after the naming), there are none.
CREATE OR REPLACE FUNCTION medicuria_identity.running_stand_ins(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS SETOF medicuria_identity.director_stand_ins
LANGUAGE sql STABLE AS $$
 SELECT d.* FROM medicuria_identity.director_stand_ins d WHERE d.cell_id=p_cell AND d.facility_id=p_fac AND d.actor_id=p_actor AND d.status='ACTIVE'
  AND d.begins_at<=clock_timestamp() AND d.ends_at>clock_timestamp()
  AND EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE'
   AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp())
  AND EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts w WHERE w.account_id=d.account_id AND w.status='ACTIVE' AND w.expires_at>clock_timestamp())
  AND NOT medicuria_identity.stand_in_conflict(p_cell,p_fac,p_actor)
$$;
-- Per service: what the director's job holds there today, cut down to the picked decisions. Operations and clinical care also follow the job's profile,
-- so a right an administrator took from the director is not handed over either. The two marks for Human Resources are no rights of any job.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_rights(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS TABLE(audience text,permission text)
LANGUAGE sql STABLE AS $$
 WITH picked AS MATERIALIZED (SELECT DISTINCT x.code FROM medicuria_identity.running_stand_ins(p_cell,p_fac,p_actor) s CROSS JOIN LATERAL unnest(s.decisions) x(code)),
 director AS (SELECT x.audience::text AS audience,x.permissions,r.permissions AS profile FROM medicuria_identity.job_audience_access x
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code) JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
   WHERE x.cell_id=p_cell AND x.facility_id=p_fac AND x.profile_code='JOB_HOSPITAL_DIRECTOR' AND NOT x.department_head AND j.active AND r.active AND EXISTS(SELECT 1 FROM picked))
 SELECT DISTINCT d.audience,m.permission FROM picked JOIN medicuria_identity.director_decision_rights() m ON m.code=picked.code JOIN director d ON m.permission=ANY(d.permissions)
  WHERE (d.audience !~ '-(operations|clinical)$' OR m.permission=ANY(d.profile))
   AND EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=m.permission AND c.active)
 UNION SELECT d.audience,CASE picked.code WHEN 'LEAVE' THEN 'm24:stand_in_leave' ELSE 'm24:stand_in_staff_changes' END FROM picked JOIN director d ON d.audience ~ '-hr$'
  WHERE picked.code IN('LEAVE','STAFF_CHANGES')
$$;

-- As in access_decisions_v1.sql, with the stand-in. staff_job_authority reads the jobs alone, so a stand-in never manages accounts or modules.
CREATE OR REPLACE FUNCTION medicuria_identity.person_permissions(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS text[] LANGUAGE sql STABLE AS $$
 WITH job AS MATERIALIZED (SELECT medicuria_identity.assignment_permissions(p_cell,p_fac,p_actor) AS perms)
 SELECT CASE WHEN cardinality(job.perms)=0 THEN job.perms ELSE ARRAY(
   SELECT unnest(job.perms) UNION SELECT x.p FROM medicuria_identity.running_requests(p_cell,p_fac,p_actor) r CROSS JOIN LATERAL unnest(r.permissions) x(p)
    WHERE EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=x.p AND c.active)
   UNION SELECT s.permission FROM medicuria_identity.stand_in_rights(p_cell,p_fac,p_actor) s WHERE s.audience ~ '-(operations|clinical)$' ORDER BY 1) END FROM job
$$;
-- The first moment something ends: a job, a request or the standing in. The grant is then built again from what is left.
CREATE OR REPLACE FUNCTION medicuria_identity.person_access_until(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $$
 SELECT LEAST((SELECT min(ends_at) FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor
   AND status='ACTIVE' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp()),
  (SELECT min(LEAST(r.shift_until,r.valid_until)) FROM medicuria_identity.running_requests(p_cell,p_fac,p_actor) r),
  (SELECT min(s.ends_at) FROM medicuria_identity.running_stand_ins(p_cell,p_fac,p_actor) s))
$$;
-- As in access_decisions_v1.sql; the last part adds the picked decisions, also in a service that the person's own job does not open.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_audience_rights(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS TABLE(audience text,permissions text[])
LANGUAGE sql STABLE AS $$
 WITH mine AS MATERIALIZED (SELECT medicuria_identity.person_permissions(p_cell,p_fac,p_actor) AS perms),
 by_profile AS (SELECT * FROM medicuria_identity.reserved_rights()),
 extra AS (SELECT DISTINCT x.p FROM medicuria_identity.running_requests(p_cell,p_fac,p_actor) r CROSS JOIN LATERAL unnest(r.permissions) x(p)),
 held AS (
  SELECT x.audience::text AS audience,x.permissions FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.job_audience_access x ON x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.profile_code=a.profile_code AND (a.department_head OR NOT x.department_head)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND r.active
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()),
 added AS (
  SELECT (SELECT min(x.audience::text) FROM medicuria_identity.job_audience_access x WHERE x.cell_id=p_cell AND x.facility_id=p_fac AND x.audience ~ b.service) AS audience,
   ARRAY(SELECT p FROM mine CROSS JOIN LATERAL unnest(mine.perms) p WHERE p LIKE b.pattern) AS permissions
   FROM by_profile b WHERE EXISTS(SELECT 1 FROM held)
  UNION ALL SELECT DISTINCT x.audience::text,ARRAY[e.p] FROM extra e JOIN medicuria_identity.job_audience_access x
   ON x.cell_id=p_cell AND x.facility_id=p_fac AND e.p=ANY(x.permissions) WHERE EXISTS(SELECT 1 FROM held)),
 every AS (SELECT * FROM held UNION ALL SELECT * FROM added WHERE added.audience IS NOT NULL AND cardinality(added.permissions)>0),
 own AS (
  SELECT h.audience,p FROM every h CROSS JOIN mine LEFT JOIN LATERAL (SELECT p FROM unnest(h.permissions) p
   WHERE EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=p AND c.active)
    AND ((h.audience !~ '-(operations|clinical)$' AND NOT EXISTS(SELECT 1 FROM by_profile b WHERE b.only_here AND p LIKE b.pattern)) OR p=ANY(mine.perms))) ok(p) ON true
  UNION ALL SELECT s.audience,s.permission FROM medicuria_identity.stand_in_rights(p_cell,p_fac,p_actor) s WHERE EXISTS(SELECT 1 FROM held))
 SELECT own.audience,COALESCE(array_agg(DISTINCT own.p ORDER BY own.p) FILTER (WHERE own.p IS NOT NULL),'{}') FROM own GROUP BY own.audience
$$;
-- As in staff_current_jobs_v1.sql: whoever decides about medicines or care rules for the director also counts as the director where a setting of
-- the pharmacy or of clinical care names jobs. The name opens nothing without the right.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_current_jobs(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_jobs text[];
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 IF p_cell IS NULL OR p_fac IS NULL OR p_actor IS NULL THEN RETURN NULL; END IF;
 SELECT array_agg(DISTINCT j.code ORDER BY j.code) INTO v_jobs FROM (
  SELECT a.profile_code::text AS code FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND r.active
   AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()
  UNION SELECT 'JOB_HOSPITAL_DIRECTOR' FROM medicuria_identity.running_stand_ins(p_cell,p_fac,p_actor) s WHERE s.decisions && ARRAY['MEDICINES','CLINICAL_RULES']) j;
 RETURN v_jobs;
END $$;

-- ---- the review of emergency access ---------------------------------------------------------------------------------------------
-- Stands in for the director in the review, while the hospital lets its director review. Nobody reviews their own access, here as everywhere.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_reviews(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_identity.running_stand_ins(p_cell,p_fac,p_who) s WHERE 'EMERGENCY_ACCESS'=ANY(s.decisions))
  AND COALESCE((SELECT medicuria_identity.bg_job_reviews(p_cell,j.profile_code,j.may_review_emergency_access) FROM medicuria_identity.job_access j
   WHERE j.cell_id=p_cell AND j.facility_id=p_fac AND j.profile_code='JOB_HOSPITAL_DIRECTOR' AND j.active),false)
$$;
-- As in emergency_access_reviewers_v1.sql, with the stand-in.
CREATE OR REPLACE FUNCTION medicuria_identity.bg_director_reviews(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT medicuria_identity.bg_reviews_by_job(p_cell,p_fac,p_who) OR medicuria_identity.stand_in_reviews(p_cell,p_fac,p_who)
  OR (NOT medicuria_identity.bg_review_jobs_chosen(p_cell)
   AND COALESCE((SELECT director_reviews_emergency FROM medicuria_identity.administration_settings WHERE cell_id=p_cell),true)
   AND (EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who
     AND a.reviews_by_setting AND a.active AND a.valid_until>clock_timestamp())
    OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'identity:emergency_access_overview')))
$$;
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_review_notices(p_cell uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE d record;
BEGIN
 UPDATE medicuria_identity.staff_notices n SET status='NOT_NEEDED' FROM medicuria_identity.break_glass_grants g
  WHERE n.cell_id=p_cell AND n.kind='EMERGENCY_REVIEW' AND n.status='PENDING' AND n.message_id IS NULL
   AND g.cell_id=n.cell_id AND g.grant_id=(n.facts->>'grant')::uuid AND g.review_status<>'PENDING';
 FOR d IN
  SELECT w.*,r.actor_id AS reviewer FROM (
    SELECT q.facility_id,q.grant_id,q.actor_id,q.review_deadline,CASE WHEN q.overdue THEN 'LATE' ELSE 'DUE' END AS stage,
     CASE WHEN q.overdue THEN md5('emergency-review-late|'||q.grant_id)::uuid ELSE q.grant_id END AS event
    FROM medicuria_identity.break_glass_review_queue q WHERE q.cell_id=p_cell AND q.review_status='PENDING' AND NOT q.currently_active) w
  JOIN LATERAL (
    SELECT b.actor_id FROM medicuria_identity.bg_authorities b WHERE b.cell_id=p_cell AND b.facility_id=w.facility_id AND b.can_review AND b.active
     AND b.valid_until>clock_timestamp()
    UNION
    SELECT a.actor_id FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
     WHERE a.cell_id=p_cell AND a.facility_id=w.facility_id AND a.status='ACTIVE' AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()
      AND j.active AND medicuria_identity.bg_job_reviews(p_cell,j.profile_code,j.may_review_emergency_access)
    UNION
    SELECT s.actor_id FROM medicuria_identity.director_stand_ins s WHERE s.cell_id=p_cell AND s.facility_id=w.facility_id AND s.status='ACTIVE'
      AND medicuria_identity.stand_in_reviews(p_cell,w.facility_id,s.actor_id)) r ON r.actor_id<>w.actor_id
  WHERE NOT EXISTS(SELECT 1 FROM medicuria_identity.staff_notices n WHERE n.event_id=w.event AND n.recipient=r.actor_id)
   AND NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts a WHERE a.cell_id=p_cell AND a.facility_id=w.facility_id AND a.subject_id=r.actor_id
     AND (a.status<>'ACTIVE' OR a.expires_at<=clock_timestamp()))
 LOOP
  INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
   VALUES(d.event,p_cell,d.facility_id,'EMERGENCY_REVIEW_'||d.stage,d.grant_id,jsonb_build_object('grantId',d.grant_id)) ON CONFLICT(event_id) DO NOTHING;
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   VALUES(d.event,p_cell,d.facility_id,NULL,'EMERGENCY_REVIEW',d.reviewer,d.actor_id,jsonb_build_object('request',d.stage,'grant',d.grant_id,
    'person',medicuria_identity.staff_person_name(p_cell,d.facility_id,d.actor_id),'deadline',to_char(d.review_deadline AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')))
   ON CONFLICT(event_id,recipient) DO NOTHING;
 END LOOP;
END $$;

-- ---- who may name, and the steps -------------------------------------------------------------------------------------------------
-- The leader jobs this person holds now by a job or an installed account of their own. Standing in for somebody never counts.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_leader_jobs(p_cell uuid,p_fac uuid,p_who uuid) RETURNS text[] LANGUAGE sql STABLE AS $$
 WITH open AS (SELECT NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts w WHERE w.cell_id=p_cell AND w.facility_id=p_fac AND w.subject_id=p_who
   AND (w.status<>'ACTIVE' OR w.expires_at<=clock_timestamp())) AS ok),
 jobs AS (SELECT a.profile_code::text AS code FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who AND a.status='ACTIVE' AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp() AND j.active),
 is_director AS (SELECT EXISTS(SELECT 1 FROM jobs WHERE code='JOB_HOSPITAL_DIRECTOR') OR EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities b
   WHERE b.cell_id=p_cell AND b.facility_id=p_fac AND b.actor_id=p_who AND b.reviews_by_setting AND b.active AND b.valid_until>clock_timestamp()) AS yes)
 SELECT CASE WHEN open.ok THEN array_remove(ARRAY[
   CASE WHEN is_director.yes THEN 'DIRECTOR' END,
   CASE WHEN EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities m WHERE m.cell_id=p_cell AND m.facility_id=p_fac AND m.admin_id=p_who AND m.active
      AND m.valid_until>clock_timestamp() AND (m.can_onboard OR m.can_switch_modules))
     OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:account_onboard')
     OR (NOT is_director.yes AND medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:settings_manage')) THEN 'ADMINISTRATOR' END,
   CASE WHEN medicuria_identity.staff_may_approve(p_cell,p_fac,p_who,'HUMAN_RESOURCES') THEN 'HR' END,
   CASE WHEN EXISTS(SELECT 1 FROM jobs WHERE code='JOB_MEDICAL_DIRECTOR') THEN 'MEDICAL_DIRECTOR' END],NULL) ELSE '{}'::text[] END FROM open,is_director
$$;
-- The job under which this person may name now; NULL when the hospital picked none of theirs.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_namer(p_cell uuid,p_fac uuid,p_who uuid) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT j FROM unnest(medicuria_identity.stand_in_leader_jobs(p_cell,p_fac,p_who)) WITH ORDINALITY x(j,n),medicuria_identity.director_stand_in_rules(p_cell,p_fac) r
  WHERE j=ANY(r.namers) ORDER BY n LIMIT 1
$$;
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_json(d medicuria_identity.director_stand_ins) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('id',d.stand_in_id,'person_id',d.actor_id,'name',medicuria_identity.staff_person_name(d.cell_id,d.facility_id,d.actor_id),
  'starts_on',d.starts_on,'ends_on',d.ends_on,'decisions',to_jsonb(d.decisions),'reason',d.reason,'named_by',medicuria_identity.staff_person_name(d.cell_id,d.facility_id,d.named_by),
  'named_by_id',d.named_by,'named_as',d.named_as,'named_at',d.named_at,'decided_by',medicuria_identity.staff_person_name(d.cell_id,d.facility_id,d.decided_by),'note',d.note,
  'ended_by',medicuria_identity.staff_person_name(d.cell_id,d.facility_id,d.ended_by),'ended_at',d.ended_at,'version',d.version,'begun',d.begins_at<=clock_timestamp(),
  'state',CASE WHEN d.status IN('REFUSED','ENDED') THEN d.status WHEN d.ends_at<=clock_timestamp() THEN 'OVER' WHEN d.status='WAITING' THEN 'WAITING'
   WHEN d.begins_at>clock_timestamp() THEN 'UPCOMING' ELSE 'ACTIVE' END)
$$;
-- The audit row, the durable hand-off and the messages of one step, in its transaction. The messages name the person, the days and the decisions.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_told(d medicuria_identity.director_stand_ins,p_audit text,p_event text,p_by uuid,p_kind text,p_outcome text,p_to uuid[])
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_event uuid:=gen_random_uuid();
BEGIN
 PERFORM medicuria_identity.append_admin_audit(d.cell_id,p_audit,d.stand_in_id,d.facility_id,d.actor_id,p_by);
 INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload) VALUES(v_event,d.cell_id,d.facility_id,p_event,d.stand_in_id,
  jsonb_build_object('person',d.actor_id,'startsOn',d.starts_on,'endsOn',d.ends_on,'decisions',to_jsonb(d.decisions),'version',d.version,'actor',p_by));
 INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
  SELECT v_event,d.cell_id,d.facility_id,d.account_id,p_kind,t,p_by,jsonb_build_object('request','STAND_IN','outcome',CASE WHEN t=d.actor_id THEN p_outcome ELSE p_outcome||'_OTHER' END,
   'person',medicuria_identity.staff_person_name(d.cell_id,d.facility_id,d.actor_id),'sender',medicuria_identity.staff_person_name(d.cell_id,d.facility_id,p_by),
   -- the days stand where a message about an account has the department
   'department',to_char(d.starts_on,'DD/MM/YYYY')||' - '||to_char(d.ends_on,'DD/MM/YYYY'),
   'jobs',(SELECT jsonb_agg(jsonb_build_object('en',x.name_en,'fr',x.name_fr,'head',false) ORDER BY x.n) FROM medicuria_identity.director_decisions() x WHERE x.code=ANY(d.decisions)),
   'reason',CASE WHEN p_outcome='REFUSED' THEN d.note ELSE d.reason END)
  FROM (SELECT DISTINCT unnest(p_to) AS t) r WHERE t IS NOT NULL AND t<>p_by;
END $$;
-- Everybody who may name now, or who is the director: for the messages.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_people(p_cell uuid,p_fac uuid,p_namers boolean) RETURNS uuid[] LANGUAGE sql STABLE AS $$
 SELECT ARRAY(SELECT c.id FROM (SELECT actor_id AS id FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=p_fac AND status='ACTIVE'
    AND profile_code IN(SELECT j.profile_code FROM medicuria_identity.job_access j JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code) WHERE j.cell_id=p_cell AND j.facility_id=p_fac
     AND (j.profile_code IN('JOB_HOSPITAL_DIRECTOR','JOB_MEDICAL_DIRECTOR') OR r.permissions && ARRAY['m33:account_onboard','m33:settings_manage','m33:staff_account_approve']))
   UNION SELECT admin_id FROM medicuria_identity.m33_authorities WHERE cell_id=p_cell AND facility_id=p_fac AND active
   UNION SELECT actor_id FROM medicuria_identity.bg_authorities WHERE cell_id=p_cell AND facility_id=p_fac AND active AND reviews_by_setting
   UNION SELECT person_id FROM medicuria_identity.staff_request_people WHERE cell_id=p_cell AND facility_id=p_fac AND active) c
  WHERE CASE WHEN p_namers THEN medicuria_identity.stand_in_namer(p_cell,p_fac,c.id) IS NOT NULL ELSE 'DIRECTOR'=ANY(medicuria_identity.stand_in_leader_jobs(p_cell,p_fac,c.id)) END)
$$;
-- Nobody gains by their own act: p_by may not name, or confirm, a person by whom p_by was named or confirmed in a period that is not over, and not an
-- account that carries their own name (a second account of the same person). Somebody else who may name can still do it.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_own_gain(p_cell uuid,p_fac uuid,p_by uuid,p_person uuid) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN p_person=p_by THEN 'SELF_GRANT_FORBIDDEN'
  WHEN EXISTS(SELECT 1 FROM medicuria_identity.director_stand_ins d WHERE d.cell_id=p_cell AND d.facility_id=p_fac AND d.actor_id=p_by AND p_person IN(d.named_by,d.decided_by)
   AND d.status IN('WAITING','ACTIVE') AND d.ends_at>clock_timestamp()) THEN 'STAND_IN_NAMED_BACK'
  WHEN lower(regexp_replace(btrim(medicuria_identity.staff_person_name(p_cell,p_fac,p_by)),'\s+',' ','g'))
   =lower(regexp_replace(btrim(medicuria_identity.staff_person_name(p_cell,p_fac,p_person)),'\s+',' ','g')) THEN 'STAND_IN_SAME_NAME' END
$$;
-- The one step. The same command id gives the same record; with other content it is refused.
CREATE OR REPLACE FUNCTION medicuria_identity.name_director_stand_in(p_cmd uuid,p_cell uuid,p_fac uuid,p_by uuid,p_person uuid,p_from date,p_to date,p_zone text,
 p_decisions text[],p_reason text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE d medicuria_identity.director_stand_ins; r record; v_as text; v_account uuid; v_picked text[]; v_gain text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 v_picked:=ARRAY(SELECT x.code FROM medicuria_identity.director_decisions() x WHERE x.code=ANY(p_decisions) ORDER BY x.n);
 IF medicuria_identity.m33_replay(p_cell,p_cmd,'DIRECTOR_STAND_IN_NAME') IS NOT NULL THEN
  SELECT * INTO d FROM medicuria_identity.director_stand_ins WHERE cell_id=p_cell AND command_id=p_cmd;
  IF (d.named_by,d.actor_id,d.starts_on,d.ends_on,d.decisions,d.reason::text) IS DISTINCT FROM (p_by,p_person,p_from,p_to,v_picked,btrim(p_reason)) THEN
   RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN medicuria_identity.stand_in_json(d);
 END IF;
 v_as:=medicuria_identity.stand_in_namer(p_cell,p_fac,p_by);
 IF v_as IS NULL THEN RAISE EXCEPTION 'AUTHORITY_DENIED:STAND_IN' USING ERRCODE='42501'; END IF;
 -- The lock first: two people who name each other in the same moment are seen one after the other.
 PERFORM pg_advisory_xact_lock(hashtextextended('m33standin:'||p_cell::text||':'||p_fac::text,0));
 v_gain:=medicuria_identity.stand_in_own_gain(p_cell,p_fac,p_by,p_person);
 IF v_gain IS NOT NULL THEN RAISE EXCEPTION '%',v_gain USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM medicuria_identity.director_stand_in_rules(p_cell,p_fac);
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 IF p_person IS NULL OR p_zone IS NULL OR p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_from<(clock_timestamp() AT TIME ZONE p_zone)::date THEN RAISE EXCEPTION 'STAND_IN_PERIOD' USING ERRCODE='22023'; END IF;
 IF p_to-p_from+1>r.max_days THEN RAISE EXCEPTION 'STAND_IN_TOO_LONG' USING ERRCODE='22023'; END IF;
 IF cardinality(v_picked)=0 OR cardinality(v_picked)<>(SELECT count(DISTINCT x) FROM unnest(p_decisions) x) OR NOT v_picked <@ r.decisions THEN
  RAISE EXCEPTION 'STAND_IN_DECISIONS' USING ERRCODE='22023'; END IF;
 -- At work here: an open account and a job of their own that runs now and on the first day.
 SELECT o.account_id INTO v_account FROM medicuria_identity.staff_account_people o JOIN medicuria_identity.workforce_accounts w USING(account_id)
  WHERE o.cell_id=p_cell AND o.facility_id=p_fac AND o.subject_id=p_person AND w.status='ACTIVE' AND w.expires_at>clock_timestamp()
   AND EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_person AND a.status='ACTIVE'
    AND a.starts_at<=clock_timestamp() AND a.ends_at>GREATEST(clock_timestamp(),p_from::timestamp AT TIME ZONE p_zone));
 IF v_account IS NULL THEN RAISE EXCEPTION 'STAND_IN_NO_ACCOUNT' USING ERRCODE='23514'; END IF;
 IF medicuria_identity.stand_in_conflict(p_cell,p_fac,p_person) THEN
  RAISE EXCEPTION 'STAND_IN_JOB_CONFLICT' USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_identity.director_stand_ins(stand_in_id,cell_id,facility_id,actor_id,account_id,starts_on,ends_on,time_zone,begins_at,ends_at,decisions,reason,max_days,second_person,status,command_id,named_by,named_as)
  VALUES(gen_random_uuid(),p_cell,p_fac,p_person,v_account,p_from,p_to,p_zone,p_from::timestamp AT TIME ZONE p_zone,(p_to+1)::timestamp AT TIME ZONE p_zone,v_picked,btrim(p_reason),r.max_days,r.second_person,
   CASE WHEN r.second_person THEN 'WAITING' ELSE 'ACTIVE' END,p_cmd,p_by,v_as) RETURNING * INTO d;
 INSERT INTO medicuria_identity.m33_commands(cell_id,command_id,operation,target,result) VALUES(p_cell,p_cmd,'DIRECTOR_STAND_IN_NAME',d.stand_in_id,d.status);
 IF r.second_person THEN
  PERFORM medicuria_identity.stand_in_told(d,'GRANT_REQUESTED','DIRECTOR_STAND_IN_ASKED',p_by,'REQUEST','ASKED',array_remove(medicuria_identity.stand_in_people(p_cell,p_fac,true),p_person));
 ELSE
  PERFORM medicuria_identity.stand_in_told(d,'GRANT_APPROVED','DIRECTOR_STAND_IN_NAMED',p_by,'DECISION','NAMED',medicuria_identity.stand_in_people(p_cell,p_fac,false)||p_person);
  PERFORM medicuria_identity.staff_access_current(p_cell,p_person);
 END IF;
 RETURN medicuria_identity.stand_in_json(d);
END $$;
-- The second person, when the hospital asks for one: another person who may name, never the one who named and never the one who is named.
CREATE OR REPLACE FUNCTION medicuria_identity.decide_director_stand_in(p_cmd uuid,p_cell uuid,p_fac uuid,p_by uuid,p_id uuid,p_approve boolean,p_note text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE d medicuria_identity.director_stand_ins; v_new text:=CASE WHEN p_approve THEN 'ACTIVE' ELSE 'REFUSED' END; v_before text; v_gain text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 PERFORM pg_advisory_xact_lock(hashtextextended('m33standin:'||p_cell::text||':'||p_fac::text,0));
 v_before:=medicuria_identity.m33_replay(p_cell,p_cmd,'DIRECTOR_STAND_IN_DECIDE');
 SELECT * INTO d FROM medicuria_identity.director_stand_ins WHERE stand_in_id=p_id AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF v_before IS NOT NULL THEN
  PERFORM medicuria_identity.staff_command_same(p_cell,p_cmd,p_id);
  IF v_before<>v_new THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN medicuria_identity.stand_in_json(d); END IF;
 IF medicuria_identity.stand_in_namer(p_cell,p_fac,p_by) IS NULL THEN RAISE EXCEPTION 'AUTHORITY_DENIED:STAND_IN' USING ERRCODE='42501'; END IF;
 IF p_by IN(d.named_by,d.actor_id) THEN RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='42501'; END IF;
 IF p_approve THEN
  v_gain:=medicuria_identity.stand_in_own_gain(p_cell,p_fac,p_by,d.actor_id);
  IF v_gain IS NOT NULL THEN RAISE EXCEPTION '%',v_gain USING ERRCODE='42501'; END IF;
 END IF;
 IF p_approve IS NULL OR (NOT p_approve AND COALESCE(char_length(btrim(p_note)),0) NOT BETWEEN 5 AND 300) THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 IF d.status<>'WAITING' OR d.ends_at<=clock_timestamp() THEN RAISE EXCEPTION 'INVALID_TRANSITION:STAND_IN' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.director_stand_ins SET status=v_new,decided_by=p_by,decided_at=clock_timestamp(),note=NULLIF(left(btrim(p_note),300),''),version=version+1 WHERE stand_in_id=p_id RETURNING * INTO d;
 INSERT INTO medicuria_identity.m33_commands(cell_id,command_id,operation,target,result) VALUES(p_cell,p_cmd,'DIRECTOR_STAND_IN_DECIDE',p_id,v_new);
 UPDATE medicuria_identity.staff_notices SET status='NOT_NEEDED' WHERE cell_id=p_cell AND account_id=d.account_id AND status='PENDING' AND message_id IS NULL AND kind='REQUEST' AND facts->>'request'='STAND_IN';
 IF p_approve THEN
  PERFORM medicuria_identity.stand_in_told(d,'GRANT_APPROVED','DIRECTOR_STAND_IN_NAMED',p_by,'DECISION','NAMED',medicuria_identity.stand_in_people(p_cell,p_fac,false)||ARRAY[d.actor_id,d.named_by]);
  PERFORM medicuria_identity.staff_access_current(p_cell,d.actor_id);
 ELSE PERFORM medicuria_identity.stand_in_told(d,'GRANT_REJECTED','DIRECTOR_STAND_IN_REFUSED',p_by,'DECISION','REFUSED',ARRAY[d.named_by]); END IF;
 RETURN medicuria_identity.stand_in_json(d);
END $$;
-- Ends it now in every service, also before its first day. The grant is built again in the same transaction. The reason is the one of the naming.
CREATE OR REPLACE FUNCTION medicuria_identity.end_director_stand_in(p_cmd uuid,p_cell uuid,p_fac uuid,p_by uuid,p_id uuid,p_version integer) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE d medicuria_identity.director_stand_ins; v_was text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 SELECT * INTO d FROM medicuria_identity.director_stand_ins WHERE stand_in_id=p_id AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF medicuria_identity.m33_replay(p_cell,p_cmd,'DIRECTOR_STAND_IN_END') IS NOT NULL THEN
  PERFORM medicuria_identity.staff_command_same(p_cell,p_cmd,p_id); RETURN medicuria_identity.stand_in_json(d); END IF;
 IF medicuria_identity.stand_in_namer(p_cell,p_fac,p_by) IS NULL AND p_by<>d.named_by THEN RAISE EXCEPTION 'AUTHORITY_DENIED:STAND_IN' USING ERRCODE='42501'; END IF;
 IF d.status NOT IN('WAITING','ACTIVE') OR d.version IS DISTINCT FROM p_version OR d.ends_at<=clock_timestamp() THEN RAISE EXCEPTION 'INVALID_TRANSITION:STAND_IN' USING ERRCODE='55000'; END IF;
 v_was:=d.status;
 UPDATE medicuria_identity.director_stand_ins SET status='ENDED',ended_by=p_by,ended_at=clock_timestamp(),version=version+1 WHERE stand_in_id=p_id RETURNING * INTO d;
 INSERT INTO medicuria_identity.m33_commands(cell_id,command_id,operation,target,result) VALUES(p_cell,p_cmd,'DIRECTOR_STAND_IN_END',p_id,'ENDED');
 UPDATE medicuria_identity.staff_notices SET status='NOT_NEEDED' WHERE cell_id=p_cell AND account_id=d.account_id AND status='PENDING' AND message_id IS NULL AND kind='REQUEST' AND facts->>'request'='STAND_IN';
 PERFORM medicuria_identity.stand_in_told(d,'GRANT_REVOKED','DIRECTOR_STAND_IN_ENDED',p_by,'ENDED','ENDED',CASE WHEN v_was='ACTIVE' THEN ARRAY[d.actor_id,d.named_by] ELSE ARRAY[d.named_by] END);
 PERFORM medicuria_identity.staff_access_current(p_cell,d.actor_id);
 RETURN medicuria_identity.stand_in_json(d);
END $$;
-- Whoever loses their last job here no longer stands in: the record ends with it, or the next job would bring the decisions back. Asked at the end of
-- the transaction, so that moving somebody from one job to another in one step changes nothing.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_leaves() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE d medicuria_identity.director_stand_ins; v_was text;
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.actor_id=NEW.actor_id
   AND a.status='ACTIVE' AND a.ends_at>clock_timestamp()) THEN RETURN NULL; END IF;
 FOR d IN SELECT * FROM medicuria_identity.director_stand_ins s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.actor_id=NEW.actor_id
   AND s.status IN('WAITING','ACTIVE') AND s.ends_at>clock_timestamp() ORDER BY s.stand_in_id FOR UPDATE LOOP
  v_was:=d.status;
  UPDATE medicuria_identity.director_stand_ins SET status='ENDED',ended_by=NEW.ended_by,ended_at=clock_timestamp(),version=version+1 WHERE stand_in_id=d.stand_in_id RETURNING * INTO d;
  UPDATE medicuria_identity.staff_notices SET status='NOT_NEEDED' WHERE cell_id=d.cell_id AND account_id=d.account_id AND status='PENDING' AND message_id IS NULL AND kind='REQUEST' AND facts->>'request'='STAND_IN';
  PERFORM medicuria_identity.stand_in_told(d,'GRANT_REVOKED','DIRECTOR_STAND_IN_ENDED',NEW.ended_by,'ENDED','ENDED',
   medicuria_identity.stand_in_people(d.cell_id,d.facility_id,false)||CASE WHEN v_was='ACTIVE' THEN ARRAY[d.actor_id,d.named_by] ELSE ARRAY[d.named_by] END);
 END LOOP;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS director_stand_in_leaves ON medicuria_identity.staff_assignments;
CREATE CONSTRAINT TRIGGER director_stand_in_leaves AFTER UPDATE ON medicuria_identity.staff_assignments DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.status='ACTIVE' AND NEW.status='ENDED') EXECUTE FUNCTION medicuria_identity.stand_in_leaves();
-- The four settings at once. The director and the administrator change them; nobody gives the naming to a job of their own that does not have it.
CREATE OR REPLACE FUNCTION medicuria_identity.set_director_stand_in_rules(p_cmd uuid,p_cell uuid,p_fac uuid,p_by uuid,p_version integer,p_namers text[],p_max_days integer,
 p_decisions text[],p_second boolean,p_reason text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r record; v_jobs text[]; v_known text[]:=ARRAY['DIRECTOR','ADMINISTRATOR','HR','MEDICAL_DIRECTOR']; v_namers text[]; v_decisions text[];
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 IF medicuria_identity.m33_replay(p_cell,p_cmd,'DIRECTOR_STAND_IN_RULES') IS NOT NULL THEN RETURN 'SAVED'; END IF;
 v_jobs:=medicuria_identity.stand_in_leader_jobs(p_cell,p_fac,p_by);
 IF NOT v_jobs && ARRAY['DIRECTOR','ADMINISTRATOR'] THEN RAISE EXCEPTION 'AUTHORITY_DENIED:STAND_IN' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33standin:'||p_cell::text||':'||p_fac::text,0));
 SELECT * INTO r FROM medicuria_identity.director_stand_in_rules(p_cell,p_fac);
 IF r.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'INVALID_TRANSITION:STAND_IN_RULES' USING ERRCODE='55000'; END IF;
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 v_namers:=ARRAY(SELECT x FROM unnest(v_known) WITH ORDINALITY k(x,n) WHERE x=ANY(p_namers) ORDER BY n);
 v_decisions:=ARRAY(SELECT x.code FROM medicuria_identity.director_decisions() x WHERE x.code=ANY(p_decisions) ORDER BY x.n);
 IF cardinality(v_namers)=0 OR NOT p_namers <@ v_known OR cardinality(v_decisions)=0 OR NOT p_decisions <@ v_decisions OR p_max_days IS NULL OR p_max_days NOT BETWEEN 1 AND 366 OR p_second IS NULL THEN
  RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 IF v_namers && v_jobs AND NOT r.namers && v_jobs THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 INSERT INTO medicuria_identity.director_stand_in_settings(cell_id,facility_id,version,namers,max_days,decisions,second_person,reason,changed_by)
  VALUES(p_cell,p_fac,r.version+1,v_namers,p_max_days,v_decisions,p_second,btrim(p_reason),p_by);
 INSERT INTO medicuria_identity.m33_commands(cell_id,command_id,operation,target,result) VALUES(p_cell,p_cmd,'DIRECTOR_STAND_IN_RULES',p_fac,'SAVED');
 PERFORM medicuria_identity.append_admin_audit(p_cell,'PROFILE_SAVED',NULL,p_fac,p_by,p_by);
 INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload) VALUES(gen_random_uuid(),p_cell,p_fac,'DIRECTOR_STAND_IN_RULES',p_fac,
  jsonb_build_object('before',to_jsonb(r),'namers',v_namers,'maxDays',p_max_days,'decisions',v_decisions,'secondPerson',p_second,'version',r.version+1,'actor',p_by));
 RETURN 'SAVED';
END $$;
-- Everything the page shows, in one answer. Everybody else reads their own periods only, an empty list when they never stood in: the menu asks this.
CREATE OR REPLACE FUNCTION medicuria_identity.director_stand_in_page(p_cell uuid,p_fac uuid,p_by uuid) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE v_jobs text[]; v_namer boolean; v_all boolean; v_items jsonb;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 v_jobs:=medicuria_identity.stand_in_leader_jobs(p_cell,p_fac,p_by);
 v_namer:=medicuria_identity.stand_in_namer(p_cell,p_fac,p_by) IS NOT NULL;
 v_all:=v_namer OR v_jobs && ARRAY['DIRECTOR','ADMINISTRATOR'];
 SELECT COALESCE(jsonb_agg(medicuria_identity.stand_in_json(q.d)||jsonb_build_object('may_decide',v_namer AND p_by NOT IN((q.d).named_by,(q.d).actor_id)) ORDER BY (q.d).starts_on DESC,(q.d).named_at DESC),'[]') INTO v_items
  FROM (SELECT d FROM medicuria_identity.director_stand_ins d WHERE d.cell_id=p_cell AND d.facility_id=p_fac AND (v_all OR d.actor_id=p_by) ORDER BY d.starts_on DESC,d.named_at DESC LIMIT 200) q;
 RETURN jsonb_build_object('items',v_items,'may_name',v_namer,'may_set',v_jobs && ARRAY['DIRECTOR','ADMINISTRATOR'],
  'settings',(SELECT to_jsonb(r) FROM medicuria_identity.director_stand_in_rules(p_cell,p_fac) r),
  'decisions',(SELECT jsonb_agg(jsonb_build_object('code',x.code,'en',x.name_en,'fr',x.name_fr) ORDER BY x.n) FROM medicuria_identity.director_decisions() x),
  'people',CASE WHEN v_namer THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('person_id',o.subject_id,'name',o.given_name||' '||o.family_name,'staff_id',o.staff_id) ORDER BY o.family_name,o.given_name)
    FROM medicuria_identity.staff_account_people o JOIN medicuria_identity.workforce_accounts w USING(account_id) WHERE o.cell_id=p_cell AND o.facility_id=p_fac AND o.subject_id<>p_by
     AND w.status='ACTIVE' AND w.expires_at>clock_timestamp() AND EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a WHERE a.cell_id=p_cell AND a.facility_id=p_fac
      AND a.actor_id=o.subject_id AND a.status='ACTIVE' AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp())),'[]') ELSE '[]'::jsonb END);
END $$;
-- For the copy of who holds which job (operations staff_job_holders): one name for each picked decision, JOB_STAND_IN_ and its code. It is no job, gives
-- no right and stands in no list of jobs. Operations sends the person the director's messages about that decision only, and lets whoever has
-- JOB_STAND_IN_RELEASE_UNPAID release a patient who cannot pay where the hospital gave that to its director. Never the director's own job: the hospital
-- may have picked that job for other decisions (V1940), which would then go along.
CREATE OR REPLACE FUNCTION medicuria_identity.stand_in_holders(p_cell uuid,p_fac uuid) RETURNS TABLE(actor_id uuid,profile_code text,ends_at timestamptz) LANGUAGE plpgsql STABLE AS $$
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 RETURN QUERY SELECT d.actor_id,x.code,max(d.ends_at) FROM medicuria_identity.director_stand_ins d
  CROSS JOIN LATERAL (SELECT 'JOB_STAND_IN_'||c FROM unnest(d.decisions) c) x(code)
  WHERE d.cell_id=p_cell AND d.facility_id=p_fac AND d.status='ACTIVE' AND EXISTS(SELECT 1 FROM medicuria_identity.running_stand_ins(p_cell,p_fac,d.actor_id) r WHERE r.stand_in_id=d.stand_in_id)
  GROUP BY d.actor_id,x.code;
END $$;

-- ---- owner's rights, and who may call ------------------------------------------------------------------------------------------
DO $f$
DECLARE s text; part text[];
BEGIN
 FOREACH s IN ARRAY ARRAY['director_decisions()|','director_decision_rights()|','director_stand_in_rules(uuid,uuid)|','stand_in_conflict(uuid,uuid,uuid)|','stand_in_own_gain(uuid,uuid,uuid,uuid)|','stand_in_leaves()|','running_stand_ins(uuid,uuid,uuid)|','stand_in_rights(uuid,uuid,uuid)|',
  'person_permissions(uuid,uuid,uuid)|','person_access_until(uuid,uuid,uuid)|','stand_in_reviews(uuid,uuid,uuid)|','bg_director_reviews(uuid,uuid,uuid)|','emergency_review_notices(uuid)|',
  'stand_in_leader_jobs(uuid,uuid,uuid)|','stand_in_namer(uuid,uuid,uuid)|','stand_in_json(medicuria_identity.director_stand_ins)|','stand_in_people(uuid,uuid,boolean)|',
  'stand_in_told(medicuria_identity.director_stand_ins,text,text,uuid,text,text,uuid[])|','staff_current_jobs(uuid,uuid,uuid)|m33_screens_runtime',
  'name_director_stand_in(uuid,uuid,uuid,uuid,uuid,date,date,text,text[],text)|m33_screens_runtime','decide_director_stand_in(uuid,uuid,uuid,uuid,uuid,boolean,text)|m33_screens_runtime',
  'end_director_stand_in(uuid,uuid,uuid,uuid,uuid,integer)|m33_screens_runtime','set_director_stand_in_rules(uuid,uuid,uuid,uuid,integer,text[],integer,text[],boolean,text)|m33_screens_runtime',
  'director_stand_in_page(uuid,uuid,uuid)|m33_screens_runtime','stand_in_holders(uuid,uuid)|grant_feed_reader'] LOOP
  part:=string_to_array(s,'|');
  EXECUTE format('ALTER FUNCTION medicuria_identity.%s SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp',part[1]);
  EXECUTE format('REVOKE ALL ON FUNCTION medicuria_identity.%s FROM PUBLIC',part[1]);
  IF part[2]<>'' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION medicuria_identity.%s TO medicuria_identity_%s',part[1],part[2]); END IF;
 END LOOP;
END $f$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_audience_rights(uuid,uuid,uuid) FROM PUBLIC;
COMMIT;
