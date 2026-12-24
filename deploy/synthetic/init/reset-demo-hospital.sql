-- Used only by ../reset-demo-hospital.sh, once per database of the DEMO stack. One transaction: either everything below happens or nothing.
-- Before this file the script sends, inside the same psql session: BEGIN; the temporary tables reset_rule and reset_person with their rows;
-- and the settings medicuria.reset_jobs and medicuria.reset_facility. psql variable "apply": 1 commits, anything else rolls back.
-- Rows go with DELETE while session_replication_role is "replica" for this transaction only: the append-only and foreign-key triggers do not
-- fire, and no trigger, constraint, policy or right is altered. Because the triggers are silent, the foreign keys are all checked by hand at
-- the end, and the whole definition of the database is compared with what it was. Any doubt raises an error, and the transaction is gone.
\set ON_ERROR_STOP on
SET LOCAL lock_timeout='20s';
SET LOCAL statement_timeout='10min';
SET LOCAL session_replication_role=replica;

CREATE FUNCTION pg_temp.table_list() RETURNS TABLE(oid oid, nsp name, rel name) LANGUAGE sql STABLE AS $f$
 SELECT c.oid,n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind='r' AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema' $f$;

-- Everything that must be the same afterwards: triggers and whether they are on, constraints, row-level security, policies, owners, rights.
CREATE FUNCTION pg_temp.definition_print() RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT md5(coalesce(string_agg(line,E'\n' ORDER BY line COLLATE "C"),'')) FROM (
  SELECT 'c '||t.nsp||'.'||t.rel||' '||c.relowner||' '||c.relrowsecurity||' '||c.relforcerowsecurity||' '||coalesce(c.relacl::text,'') AS line
   FROM pg_temp.table_list() t JOIN pg_class c ON c.oid=t.oid
  UNION ALL SELECT 't '||t.nsp||'.'||t.rel||' '||g.tgname||' '||g.tgenabled::text||' '||md5(pg_get_triggerdef(g.oid)) FROM pg_temp.table_list() t JOIN pg_trigger g ON g.tgrelid=t.oid
  UNION ALL SELECT 'k '||t.nsp||'.'||t.rel||' '||k.conname||' '||k.convalidated||' '||md5(pg_get_constraintdef(k.oid)) FROM pg_temp.table_list() t JOIN pg_constraint k ON k.conrelid=t.oid
  UNION ALL SELECT 'p '||t.nsp||'.'||t.rel||' '||p.polname||' '||p.polcmd::text||' '||p.polroles::text||' '||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||' '||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'')
   FROM pg_temp.table_list() t JOIN pg_policy p ON p.polrelid=t.oid) s $f$;

CREATE TEMP TABLE reset_count(tab regclass, action text, gone bigint NOT NULL DEFAULT 0, stay bigint, why text) ON COMMIT DROP;

DO $reset$
DECLARE v_before text:=pg_temp.definition_print(); v_r record; v_k record; v_n bigint; v_again boolean; v_jobs int; v_missing text;
BEGIN
 IF current_database() !~ '^[a-z_]+_synthetic_test$' OR current_database() ~ '^restore_' THEN RAISE EXCEPTION 'refused: % is not a demo database',current_database(); END IF;
 IF pg_is_in_recovery() THEN RAISE EXCEPTION 'refused: this is the standby'; END IF;
 IF current_setting('session_replication_role')<>'replica' THEN RAISE EXCEPTION 'refused: triggers are still active'; END IF;
 v_jobs:=cardinality(string_to_array(nullif(current_setting('medicuria.reset_jobs'),''),','));
 IF v_jobs IS NULL OR v_jobs<2 OR EXISTS(SELECT 1 FROM unnest(string_to_array(current_setting('medicuria.reset_jobs'),',')) s WHERE s !~ '^[0-9a-f-]{36}$')
  THEN RAISE EXCEPTION 'refused: the list of job accounts is empty or damaged'; END IF;
 -- A trigger that fires even now, or an event trigger, would do something nobody planned for.
 IF EXISTS(SELECT 1 FROM pg_trigger g JOIN pg_temp.table_list() t ON t.oid=g.tgrelid WHERE g.tgenabled IN('A','R')) OR EXISTS(SELECT 1 FROM pg_event_trigger WHERE evtenabled<>'D')
  THEN RAISE EXCEPTION 'refused: a trigger here ignores the maintenance mode'; END IF;
 -- The hospital in this database is the demo hospital the secrets were made for, and the only one.
 IF to_regclass('public.hospital_facilities') IS NOT NULL THEN
  EXECUTE $q$ SELECT count(*) FROM public.hospital_facilities $q$ INTO v_n;
  IF v_n<>1 THEN RAISE EXCEPTION 'refused: % facilities, expected one',v_n; END IF;
  EXECUTE $q$ SELECT count(*) FROM public.hospital_facilities WHERE facility_code='SYNTHETIC-FACILITY' AND facility_id::text=current_setting('medicuria.reset_facility') $q$ INTO v_n;
  IF v_n<>1 THEN RAISE EXCEPTION 'refused: this is not the demo facility'; END IF;
 END IF;

 -- 1. Which rule covers which table (first match wins).
 INSERT INTO reset_count(tab,action,why)
 SELECT t.oid::regclass, CASE WHEN t.rel ~ '^m39_' OR t.rel='signin_migrations' THEN 'keep' ELSE m.action END,
        CASE WHEN t.rel ~ '^m39_' OR t.rel='signin_migrations' THEN 'installation bookkeeping' ELSE m.why END
 FROM pg_temp.table_list() t LEFT JOIN LATERAL (
  SELECT q.action,q.why FROM reset_rule q, unnest(string_to_array(q.globs,' ')) g WHERE t.rel ~ ('^'||replace(g,'*','.*')||'$') ORDER BY q.n LIMIT 1) m ON true;
 SELECT string_agg(tab::text,', ') INTO v_missing FROM reset_count WHERE action IS NULL OR action NOT IN('keep','clear','where','orphans');
 IF v_missing IS NOT NULL THEN RAISE EXCEPTION 'refused: no rule for %',v_missing; END IF;

 -- 2. Conditions first, in the order of the rules (a condition may look at a table that an earlier line has already cleaned), then the full tables.
 FOR v_r IN SELECT c.tab,q.action,q.cond FROM reset_count c JOIN pg_class p ON p.oid=c.tab CROSS JOIN LATERAL (
   SELECT q.n,q.action,q.cond FROM reset_rule q, unnest(string_to_array(q.globs,' ')) g WHERE p.relname ~ ('^'||replace(g,'*','.*')||'$') ORDER BY q.n LIMIT 1) q
  WHERE c.action IN('where','clear') ORDER BY c.action DESC,q.n,c.tab::text LOOP
  IF (v_r.action='where')=(coalesce(v_r.cond,'')='') THEN RAISE EXCEPTION 'refused: the rule for % is not complete',v_r.tab; END IF;
  EXECUTE format('DELETE FROM %s x',v_r.tab)||CASE WHEN v_r.action='where' THEN ' WHERE '||v_r.cond ELSE '' END;
  GET DIAGNOSTICS v_n=ROW_COUNT;
  UPDATE reset_count SET gone=v_n WHERE tab=v_r.tab;
 END LOOP;

 -- 3. Every foreign key as a condition "this child row has no parent".
 CREATE TEMP TABLE reset_fk ON COMMIT DROP AS
 SELECT k.conname,k.conrelid::regclass AS child,k.confrelid::regclass AS parent,
  (SELECT string_agg(format('x.%I IS NOT NULL',a.attname),' AND ') FROM unnest(k.conkey) u(c) JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=u.c)
  ||format(' AND NOT EXISTS (SELECT 1 FROM %s p WHERE ',k.confrelid::regclass)
  ||(SELECT string_agg(format('p.%I=x.%I',pa.attname,ca.attname),' AND ') FROM unnest(k.conkey,k.confkey) u(c,p)
      JOIN pg_attribute ca ON ca.attrelid=k.conrelid AND ca.attnum=u.c JOIN pg_attribute pa ON pa.attrelid=k.confrelid AND pa.attnum=u.p)||')' AS lost,
  k.confmatchtype
 FROM pg_constraint k JOIN pg_temp.table_list() t ON t.oid=k.conrelid WHERE k.contype='f';
 IF EXISTS(SELECT 1 FROM reset_fk WHERE confmatchtype<>'s') THEN RAISE EXCEPTION 'refused: a foreign key of a kind this script does not know'; END IF;
 LOOP
  v_again:=false;
  FOR v_k IN SELECT x.* FROM reset_fk x JOIN reset_count c ON c.tab=x.child AND c.action='orphans' LOOP
   EXECUTE format('DELETE FROM %s x WHERE %s',v_k.child,v_k.lost);
   GET DIAGNOSTICS v_n=ROW_COUNT;
   IF v_n>0 THEN v_again:=true; UPDATE reset_count SET gone=gone+v_n WHERE tab=v_k.child; END IF;
  END LOOP;
  EXIT WHEN NOT v_again;
 END LOOP;
 FOR v_k IN SELECT * FROM reset_fk LOOP
  EXECUTE format('SELECT count(*) FROM %s x WHERE %s',v_k.child,v_k.lost) INTO v_n;
  IF v_n>0 THEN RAISE EXCEPTION 'refused: % rows of % would point at removed rows of % (%)',v_n,v_k.child,v_k.parent,v_k.conname; END IF;
 END LOOP;

 -- 4. Names on screen of the staff records that stay. Codes, numbers, ids and links do not change.
 IF to_regclass('medicuria_hr.staff') IS NOT NULL THEN
  EXECUTE $q$ SELECT count(*) FROM medicuria_hr.staff s WHERE NOT EXISTS(SELECT 1 FROM reset_person p WHERE p.subject=s.user_ref) $q$ INTO v_n;
  IF v_n>0 THEN RAISE EXCEPTION 'refused: % kept staff records have no name in the list',v_n; END IF;
  EXECUTE $q$ SELECT count(*) FROM medicuria_hr.staff $q$ INTO v_n;
  IF v_n=0 THEN RAISE EXCEPTION 'refused: no staff record of a job account is left'; END IF;
  EXECUTE $q$ UPDATE medicuria_hr.staff s SET given_name=p.given,family_name=p.family,version=s.version+1,updated_at=now()
   FROM reset_person p WHERE p.subject=s.user_ref AND s.given_name IN ('SYNTHETIC','Staff') $q$;
  EXECUTE $q$ UPDATE medicuria_hr.departments SET name='Clinical services' WHERE name='SYNTHETIC Demo Clinical Department' $q$;
  EXECUTE $q$ UPDATE medicuria_hr.positions SET title='Clinical staff' WHERE title='SYNTHETIC Demo Clinical Staff' $q$;
 END IF;

 -- 5. What stays, and proof that no definition changed.
 FOR v_r IN SELECT tab FROM reset_count LOOP
  EXECUTE format('SELECT count(*) FROM %s',v_r.tab) INTO v_n;
  UPDATE reset_count SET stay=v_n WHERE tab=v_r.tab;
 END LOOP;
 IF pg_temp.definition_print()<>v_before THEN RAISE EXCEPTION 'refused: a definition changed (trigger, constraint, policy or right)'; END IF;
END
$reset$;

SELECT 'ROW',tab,action,gone,stay,why FROM reset_count WHERE gone>0 OR stay>0 ORDER BY gone DESC,tab::text;
SELECT 'SUM',current_database(),count(*),sum(gone),sum(stay),count(*) FILTER (WHERE gone=0 AND stay=0) FROM reset_count;
\if :apply
COMMIT;
\else
ROLLBACK;
\endif
SELECT 'END',:'apply';
