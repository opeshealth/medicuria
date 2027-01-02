-- MEDICURIA M33 additive: which decisions of the hospital are left without anybody. Apply after director_stand_in_v1.sql, as the same owner.
-- Safe to apply again. Undo: services/identity/undo/U_picked_jobs_v1.sql
--
-- A hospital picks in the control panel which jobs take a decision (operations: money and purchases; pharmacy: second person and counter sale;
-- laboratory: who validates; audit record: who reviews). Each pick is refused when nobody holds it at that moment, but the last holder can leave later. The services copy
-- their picks in force here (note_picked_jobs; the service keeps the setting, this is only its copy), so that
--  * the page that takes a job or an account away can say beforehand what is left without anybody (picks_left_without). It never stops the step;
--  * the administrators get one notice a day while a pick has no holder (picked_job_notices, called by staff-signin that words it).
-- A pick that leaves a decision with whoever holds the right (BY_RIGHT), or that names no job, has nobody to miss and is not kept.
-- The login that reads the grant feed may write this copy and nothing else. The audit service has no login here: staff-signin asks and notes for it
-- (audit_pick_held, note_audit_pick; AuditPickController). The names below are those of the settings register.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.running_stand_ins(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply director_stand_in_v1.sql first'; END IF;
END $g$;
CREATE TABLE IF NOT EXISTS medicuria_identity.picked_jobs(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 source varchar(12) NOT NULL,
 pick_key varchar(60) NOT NULL,
 jobs text[] NOT NULL CHECK(cardinality(jobs) BETWEEN 1 AND 64),
 noted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,pick_key));
ALTER TABLE medicuria_identity.picked_jobs DROP CONSTRAINT IF EXISTS picked_jobs_source_check;
ALTER TABLE medicuria_identity.picked_jobs ADD CONSTRAINT picked_jobs_source_check CHECK(source IN('OPERATIONS','PHARMACY','LABORATORY','AUDIT'));
ALTER TABLE medicuria_identity.picked_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_identity.picked_jobs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS m33_cell_scope ON medicuria_identity.picked_jobs;
CREATE POLICY m33_cell_scope ON medicuria_identity.picked_jobs USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid);
REVOKE ALL ON medicuria_identity.picked_jobs FROM PUBLIC;

-- The picks that can be left without anybody, in the order they are shown. stand_in: the decisions of the director with which a stand-in counts as the
-- picked director, as medicuria_operations.decision_job_rules() has them (V1941; tests/picked_jobs.test.mjs compares the two).
CREATE OR REPLACE FUNCTION medicuria_identity.picked_job_names() RETURNS TABLE(n integer,source text,pick_key text,name_en text,name_fr text,stand_in text[]) LANGUAGE sql IMMUTABLE AS $$
 VALUES(1,'LABORATORY','lab.validatorJobs','Validate and release laboratory results','Valider et libérer les résultats de laboratoire',ARRAY[]::text[]),
  (2,'PHARMACY','SECOND_PERSON_JOBS_STOCK','Pharmacy, second person: stock changes','Pharmacie, deuxième personne : changements de stock',ARRAY[]::text[]),
  (3,'PHARMACY','SECOND_PERSON_JOBS_SETTINGS','Pharmacy, second person: rules and lists','Pharmacie, deuxième personne : règles et listes',ARRAY[]::text[]),
  (4,'PHARMACY','SECOND_PERSON_JOBS_PROBLEMS','Pharmacy, second person: problems and open supplies','Pharmacie, deuxième personne : problèmes et remises ouvertes',ARRAY[]::text[]),
  (5,'PHARMACY','SECOND_PERSON_JOBS_SUPPLIER','Pharmacy, second person: claims to a supplier','Pharmacie, deuxième personne : réclamations aux fournisseurs',ARRAY[]::text[]),
  (6,'PHARMACY','SECOND_PERSON_JOBS_REFERENCE','Pharmacy, second person: facts of a medicine','Pharmacie, deuxième personne : données d’un médicament',ARRAY[]::text[]),
  (7,'PHARMACY','OPENING_STOCK_APPROVERS','Approve the opening stock of the pharmacy','Approuver le stock de départ de la pharmacie',ARRAY[]::text[]),
  (8,'PHARMACY','COUNTER_SALE_SELLERS','Sell medicines without a prescription','Vendre des médicaments sans ordonnance',ARRAY[]::text[]),
  (9,'PHARMACY','COUNTER_SALE_MARKERS','Say which medicines are sold without a prescription','Dire quels médicaments sont vendus sans ordonnance',ARRAY[]::text[]),
  (10,'PHARMACY','COUNTER_SALE_RETURNERS','Take a counter sale back','Reprendre une vente au comptoir',ARRAY[]::text[]),
  (11,'OPERATIONS','money_back_decision_jobs','Refunds, cancelled invoices, corrections and supplier bills','Remboursements, annulations de factures, corrections et factures fournisseurs',ARRAY['PRICES_REFUNDS']),
  (12,'OPERATIONS','discount_decision_jobs','Discounts','Remises',ARRAY['PRICES_REFUNDS']),
  (13,'OPERATIONS','credit_decision_jobs','Credit and exemptions','Crédits et exonérations',ARRAY['PRICES_REFUNDS']),
  (14,'OPERATIONS','transfer_check_jobs','Check of transfers and mobile payments','Contrôle des virements et paiements mobiles',ARRAY['PRICES_REFUNDS']),
  (15,'OPERATIONS','price_and_setup_decision_jobs','Prices and the billing setup','Prix et réglages de facturation',ARRAY['HOSPITAL_RULES','PRICES_REFUNDS']),
  (16,'OPERATIONS','shift_approval_jobs','Closing the shift of another cashier','Clôture de la caisse d’un autre caissier',ARRAY['PRICES_REFUNDS']),
  (17,'OPERATIONS','purchase_decision_jobs','Purchase requests','Demandes d’achat',ARRAY['PURCHASES']),
  (18,'OPERATIONS','stock_request_decision_jobs','Stock requests','Demandes de stock',ARRAY['STOCK']),
  (19,'OPERATIONS','maintenance_plan_decision_jobs','Maintenance plans','Plans de maintenance',ARRAY['HOSPITAL_RULES']),
  (20,'OPERATIONS','emergency_exception_decision_jobs','Emergency exception in theatre','Exception d’urgence au bloc',ARRAY['CLINICAL_RULES']),
  (21,'OPERATIONS','blood_policy_decision_jobs','Blood bank rules','Règles de la banque de sang',ARRAY['HOSPITAL_RULES']),
  (22,'OPERATIONS','document_approval_jobs','Documents and signing keys','Documents et clés de signature',ARRAY['HOSPITAL_RULES']),
  (23,'OPERATIONS','message_route_decision_jobs','Where messages go','Destination des messages',ARRAY['HOSPITAL_RULES']),
  (24,'OPERATIONS','transport_exception_decision_jobs','Problems during a trip','Problèmes pendant un trajet',ARRAY['INCIDENTS']),
  (25,'AUDIT','m34.audit.reviewJobs','Review exports, holds and retention of the audit record','Examiner les exports, les gels et la conservation du journal d’audit',ARRAY[]::text[])
$$;

-- The jobs one person counts for in one pick, as the service of that pick counts them. Operations: the jobs given and running, and the director's while
-- they stand in with that kind of decision. Pharmacy, laboratory and audit record: the jobs the sign-in names in the token (staff_current_jobs); in the pharmacy whoever
-- approves stock and reviews the rules also heads it (pharmacy-core, Actor.jobCodes), as no such job is given.
CREATE OR REPLACE FUNCTION medicuria_identity.pick_jobs_of(p_cell uuid,p_fac uuid,p_key text,p_actor uuid) RETURNS text[] LANGUAGE sql STABLE AS $$
 SELECT CASE k.source WHEN 'OPERATIONS' THEN
   ARRAY(SELECT a.profile_code::text FROM medicuria_identity.staff_assignments a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor
     AND a.status='ACTIVE' AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()
    UNION SELECT 'JOB_HOSPITAL_DIRECTOR' FROM medicuria_identity.running_stand_ins(p_cell,p_fac,p_actor) s WHERE s.decisions&&k.stand_in)
  ELSE COALESCE(medicuria_identity.staff_current_jobs(p_cell,p_fac,p_actor),ARRAY[]::text[])
   ||CASE WHEN k.source='PHARMACY' AND (SELECT COALESCE(bool_or('pharmacy.stock.approve'=ANY(r.permissions)),false) AND COALESCE(bool_or('pharmacy.config.review'=ANY(r.permissions)),false)
      FROM medicuria_identity.staff_audience_rights(p_cell,p_fac,p_actor) r) THEN ARRAY['JOB_HEAD_PHARMACIST'] ELSE ARRAY[]::text[] END END
 FROM medicuria_identity.picked_job_names() k WHERE k.pick_key=p_key
$$;
-- Does anybody with an active account count for one of these jobs, leaving out one person (NULL: nobody is left out)?
CREATE OR REPLACE FUNCTION medicuria_identity.pick_held(p_cell uuid,p_fac uuid,p_key text,p_jobs text[],p_without uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people o JOIN medicuria_identity.workforce_accounts w USING(account_id)
  WHERE o.cell_id=p_cell AND o.facility_id=p_fac AND w.status='ACTIVE' AND w.expires_at>clock_timestamp() AND o.subject_id IS DISTINCT FROM p_without
   AND medicuria_identity.pick_jobs_of(p_cell,p_fac,p_key,o.subject_id)&&p_jobs)
$$;

-- For pharmacy-core before it saves a pick: as any_job_held, with the head of the pharmacy.
CREATE OR REPLACE FUNCTION medicuria_identity.any_pharmacy_job_held(p_cell uuid,p_fac uuid,p_jobs text[]) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 RETURN medicuria_identity.pick_held(p_cell,p_fac,'COUNTER_SALE_SELLERS',p_jobs,NULL);
END $$;

-- One service's picks in force, all of them at once: {"key":["JOB_A","JOB_B"]}. What is no longer there is taken out. True when something changed.
CREATE OR REPLACE FUNCTION medicuria_identity.note_picked_jobs(p_cell uuid,p_fac uuid,p_source text,p_picks jsonb) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_gone integer; v_put integer;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 IF p_source IS NULL OR p_source NOT IN('OPERATIONS','PHARMACY','LABORATORY','AUDIT') OR p_picks IS NULL OR jsonb_typeof(p_picks)<>'object'
  OR EXISTS(SELECT 1 FROM jsonb_each(p_picks) e WHERE jsonb_typeof(e.value)<>'array'
   OR NOT EXISTS(SELECT 1 FROM medicuria_identity.picked_job_names() k WHERE k.source=p_source AND k.pick_key=e.key)) THEN
  RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(p_picks) e CROSS JOIN LATERAL jsonb_array_elements_text(e.value) j WHERE j IS NULL OR (j<>'BY_RIGHT' AND j !~ '^JOB_[A-Z0-9_]{1,56}$')) THEN
  RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 DELETE FROM medicuria_identity.picked_jobs p WHERE p.cell_id=p_cell AND p.facility_id=p_fac AND p.source=p_source
  AND (p_picks->p.pick_key IS NULL OR jsonb_array_length(p_picks->p.pick_key)=0 OR p_picks->p.pick_key ? 'BY_RIGHT');
 GET DIAGNOSTICS v_gone=ROW_COUNT;
 INSERT INTO medicuria_identity.picked_jobs AS p(cell_id,facility_id,source,pick_key,jobs)
  SELECT p_cell,p_fac,p_source,e.key,ARRAY(SELECT DISTINCT j FROM jsonb_array_elements_text(e.value) j ORDER BY j)
   FROM jsonb_each(p_picks) e WHERE jsonb_array_length(e.value)>0 AND NOT e.value ? 'BY_RIGHT'
  ON CONFLICT(cell_id,facility_id,pick_key) DO UPDATE SET jobs=EXCLUDED.jobs,noted_at=clock_timestamp() WHERE p.jobs<>EXCLUDED.jobs;
 GET DIAGNOSTICS v_put=ROW_COUNT;
 RETURN v_gone+v_put>0;
END $$;

-- For staff-signin, which asks and notes on behalf of the audit service: the one pick of that service and no other. An empty list takes the copy out.
CREATE OR REPLACE FUNCTION medicuria_identity.audit_pick_held(p_cell uuid,p_fac uuid,p_jobs text[]) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 RETURN medicuria_identity.pick_held(p_cell,p_fac,'m34.audit.reviewJobs',p_jobs,NULL);
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.note_audit_pick(p_cell uuid,p_fac uuid,p_jobs text[]) RETURNS boolean LANGUAGE sql AS $$
 SELECT medicuria_identity.note_picked_jobs(p_cell,p_fac,'AUDIT',jsonb_build_object('m34.audit.reviewJobs',to_jsonb(p_jobs)))
$$;

-- The picks that have a holder now and would have none once this person stops. p_kind: ACCOUNT (the account is suspended or closed, p_ref its id),
-- STAFF (the person with this staff ID leaves or their record is removed), JOB (this one job ends, p_ref the assignment). Only for whoever may read
-- the staff accounts. Names of decisions only. An empty list: nothing is left without anybody, or the person has no account.
CREATE OR REPLACE FUNCTION medicuria_identity.picks_left_without(p_cell uuid,p_fac uuid,p_by uuid,p_kind text,p_ref text) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE v_who uuid; v_kept text[]:='{}';
BEGIN
 PERFORM medicuria_identity.staff_request_reader(p_cell,p_fac,p_by);
 IF p_kind='STAFF' THEN SELECT subject_id INTO v_who FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND facility_id=p_fac AND staff_id=p_ref;
 ELSIF p_kind='ACCOUNT' THEN SELECT subject_id INTO v_who FROM medicuria_identity.workforce_accounts WHERE cell_id=p_cell AND facility_id=p_fac AND account_id=p_ref::uuid;
 ELSIF p_kind='JOB' THEN
  SELECT actor_id INTO v_who FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=p_fac AND assignment_id=p_ref::uuid;
  -- What the person still holds afterwards: the other running jobs.
  SELECT COALESCE(array_agg(a.profile_code::text),'{}') INTO v_kept FROM medicuria_identity.staff_assignments a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=v_who AND a.assignment_id<>p_ref::uuid AND a.status='ACTIVE' AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp();
 ELSE RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 IF v_who IS NULL THEN RETURN '[]'::jsonb; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('key',k.pick_key,'name_en',k.name_en,'name_fr',k.name_fr) ORDER BY k.n)
  FROM medicuria_identity.picked_jobs p JOIN medicuria_identity.picked_job_names() k USING(pick_key)
  WHERE p.cell_id=p_cell AND p.facility_id=p_fac AND NOT v_kept&&p.jobs AND NOT medicuria_identity.pick_held(p_cell,p_fac,p.pick_key,p.jobs,v_who)
   AND medicuria_identity.pick_held(p_cell,p_fac,p.pick_key,p.jobs,NULL)),'[]'::jsonb);
END $$;

-- One notice a day (p_day, the hospital's own day) to each administrator who may ask for access, while a pick has no holder. The same people as the
-- notice of the access review. Called every few seconds: the day is part of the event, so a second call of the day writes nothing.
CREATE OR REPLACE FUNCTION medicuria_identity.picked_job_notices(p_cell uuid,p_day date) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE f record; d record; v_event uuid; v_facts jsonb; v_told integer:=0; v_scope text:=current_setting('medicuria.facility',true);
BEGIN
 IF p_cell IS NULL OR p_day IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 FOR f IN SELECT DISTINCT p.facility_id FROM medicuria_identity.picked_jobs p WHERE p.cell_id=p_cell LOOP
  v_event:=md5('picked-jobs-empty|'||p_cell||'|'||f.facility_id||'|'||p_day)::uuid;
  CONTINUE WHEN EXISTS(SELECT 1 FROM medicuria_identity.m33_outbox o WHERE o.event_id=v_event);
  PERFORM set_config('medicuria.facility',f.facility_id::text,true);
  SELECT jsonb_agg(jsonb_build_object('en',k.name_en,'fr',k.name_fr) ORDER BY k.n) INTO v_facts
   FROM medicuria_identity.picked_jobs p JOIN medicuria_identity.picked_job_names() k USING(pick_key)
   WHERE p.cell_id=p_cell AND p.facility_id=f.facility_id AND NOT medicuria_identity.pick_held(p_cell,f.facility_id,p.pick_key,p.jobs,NULL);
  CONTINUE WHEN v_facts IS NULL;
  FOR d IN
   SELECT a.admin_id AS who FROM medicuria_identity.admin_authorities a
    WHERE a.cell_id=p_cell AND a.facility_id=f.facility_id AND a.can_request AND a.active AND a.valid_until>clock_timestamp()
     AND NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts w WHERE w.cell_id=p_cell AND w.facility_id=a.facility_id AND w.subject_id=a.admin_id
      AND (w.status<>'ACTIVE' OR w.expires_at<=clock_timestamp()))
   UNION
   SELECT w.subject_id FROM medicuria_identity.workforce_accounts w
    WHERE w.cell_id=p_cell AND w.facility_id=f.facility_id AND medicuria_identity.staff_job_authority(p_cell,w.facility_id,w.subject_id,'m33:grant_request')
  LOOP
   INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
    VALUES(v_event,p_cell,f.facility_id,'PICKED_JOBS_EMPTY',f.facility_id,jsonb_build_object('picks',jsonb_array_length(v_facts))) ON CONFLICT(event_id) DO NOTHING;
   -- The kind of the access review: another kind would be refused by the earlier files, which set the list of kinds again at every start.
   INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
    VALUES(v_event,p_cell,f.facility_id,NULL,'ACCESS_REVIEW',d.who,d.who,jsonb_build_object('request','PICKS_EMPTY','jobs',v_facts)) ON CONFLICT(event_id,recipient) DO NOTHING;
   v_told:=v_told+1;
  END LOOP;
 END LOOP;
 PERFORM set_config('medicuria.facility',COALESCE(v_scope,''),true);
 RETURN v_told;
END $$;

DO $f$
DECLARE s text; part text[];
BEGIN
 FOREACH s IN ARRAY ARRAY['picked_job_names()|','pick_jobs_of(uuid,uuid,text,uuid)|','pick_held(uuid,uuid,text,text[],uuid)|','any_pharmacy_job_held(uuid,uuid,text[])|grant_feed_reader',
  'note_picked_jobs(uuid,uuid,text,jsonb)|grant_feed_reader','audit_pick_held(uuid,uuid,text[])|m33_screens_runtime','note_audit_pick(uuid,uuid,text[])|m33_screens_runtime',
  'picks_left_without(uuid,uuid,uuid,text,text)|m33_screens_runtime','picked_job_notices(uuid,date)|m33_screens_runtime'] LOOP
  part:=string_to_array(s,'|');
  EXECUTE format('ALTER FUNCTION medicuria_identity.%s SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp',part[1]);
  EXECUTE format('REVOKE ALL ON FUNCTION medicuria_identity.%s FROM PUBLIC',part[1]);
  IF part[2]<>'' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION medicuria_identity.%s TO medicuria_identity_%s',part[1],part[2]); END IF;
 END LOOP;
END $f$;
-- As in emergency_access_reviewers_v1.sql; only the list of who is told comes from emergency_reviewers, so everybody who may review an emergency access is told.
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_review_notices(p_cell uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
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
  -- whoever may review is told: the one list of access_decisions_v1.sql, by job, by the overview right of the director and by name
  JOIN LATERAL (SELECT e.id AS actor_id FROM medicuria_identity.emergency_reviewers(p_cell,w.facility_id) e(id)) r ON r.actor_id<>w.actor_id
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
COMMIT;
