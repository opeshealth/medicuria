-- V191 - M37 provider account quota shared by every facility and every process, with a per-facility allocation. Additive, M37-owned. Apply after V151.
-- V151 counts within one facility. A provider account (one SMS or e-mail contract) is normally used by all facilities, so its ceiling needs one count.
-- The account row holds no facility, recipient or message data and the runtime role has no privilege on it: permits are taken only through the function.
BEGIN;
CREATE TABLE medicuria_operations.notification_provider_windows(
 provider varchar(40) PRIMARY KEY CHECK(provider ~ '^[a-z0-9_-]{1,40}$'),
 window_start timestamptz NOT NULL,
 used integer NOT NULL CHECK(used>=0),
 unallocated_used integer NOT NULL CHECK(unallocated_used BETWEEN 0 AND used)
);
ALTER TABLE medicuria_operations.notification_provider_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.notification_provider_windows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.notification_provider_windows FROM PUBLIC;
CREATE POLICY m37_account_owner ON medicuria_operations.notification_provider_windows FOR ALL TO CURRENT_USER USING(true) WITH CHECK(true);

CREATE TABLE medicuria_operations.notification_provider_allocations(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 provider varchar(40) NOT NULL CHECK(provider ~ '^[a-z0-9_-]{1,40}$'),
 per_minute integer NOT NULL CHECK(per_minute BETWEEN 0 AND 100000),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,provider)
);
CREATE TABLE medicuria_operations.notification_allocation_history(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, provider varchar(40) NOT NULL,
 revision bigint NOT NULL, per_minute integer NOT NULL, actor_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,provider,revision)
);
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['notification_provider_allocations','notification_allocation_history'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY operations_scoped_m37 ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
-- The owner reads every allocation to keep their sum inside the account.
CREATE POLICY m37_account_owner ON medicuria_operations.notification_provider_allocations FOR SELECT TO CURRENT_USER USING(true);
GRANT SELECT,INSERT,UPDATE(per_minute,revision,updated_by,updated_at) ON medicuria_operations.notification_provider_allocations TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.notification_allocation_history TO medicuria_operations_runtime;

-- Sum promised to the other facilities. It returns one number and no facility.
CREATE FUNCTION medicuria_operations.notification_allocated_elsewhere(p_provider text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT COALESCE(sum(a.per_minute),0)::bigint FROM medicuria_operations.notification_provider_allocations a
 WHERE a.provider=p_provider AND (a.cell_id,a.facility_id) IS DISTINCT FROM
  (NULLIF(current_setting('medicuria.cell',true),'')::uuid,NULLIF(current_setting('medicuria.facility',true),'')::uuid)
$fn$;

-- One permit of the account for the facility of this transaction. True means taken. The row lock lasts to commit, so two processes cannot both take the last one.
-- A facility with an allocation is limited by that allocation in its own V151 window (caller) and draws on the account here. A facility without one draws on what
-- no facility was promised. Routine messages stop at 100-p_reserve percent of the account; only escalations use the rest.
CREATE FUNCTION medicuria_operations.take_notification_provider_permit(p_provider text,p_account integer,p_reserve integer,p_escalation boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE
 w medicuria_operations.notification_provider_windows%ROWTYPE;
 minute timestamptz;
 allocated boolean;
 pool bigint;
 routine integer;
BEGIN
 IF NULLIF(current_setting('medicuria.cell',true),'') IS NULL OR NULLIF(current_setting('medicuria.facility',true),'') IS NULL
  OR p_account IS NULL OR p_reserve IS NULL OR p_reserve NOT BETWEEN 0 AND 50 OR p_escalation IS NULL THEN
  RAISE EXCEPTION 'm37_provider_permit_scope' USING ERRCODE='42501';
 END IF;
 IF p_account<1 THEN RETURN false; END IF;
 INSERT INTO medicuria_operations.notification_provider_windows VALUES(p_provider,date_trunc('minute',clock_timestamp()),0,0) ON CONFLICT(provider) DO NOTHING;
 SELECT * INTO w FROM medicuria_operations.notification_provider_windows WHERE provider=p_provider FOR UPDATE;
 minute:=GREATEST(w.window_start,date_trunc('minute',clock_timestamp()));
 IF w.window_start<minute THEN w.used:=0; w.unallocated_used:=0; END IF;
 SELECT EXISTS(SELECT 1 FROM medicuria_operations.notification_provider_allocations a WHERE a.provider=p_provider
  AND a.cell_id=current_setting('medicuria.cell')::uuid AND a.facility_id=current_setting('medicuria.facility')::uuid) INTO allocated;
 routine:=GREATEST(1,p_account-ceil(p_account*p_reserve/100.0)::integer);
 IF w.used>=(CASE WHEN p_escalation THEN p_account ELSE routine END) THEN RETURN false; END IF;
 IF NOT allocated THEN
  SELECT p_account-COALESCE(sum(a.per_minute),0) INTO pool FROM medicuria_operations.notification_provider_allocations a WHERE a.provider=p_provider;
  IF NOT p_escalation AND pool>0 THEN pool:=GREATEST(1,pool-ceil(pool*p_reserve/100.0)::bigint); END IF;
  IF w.unallocated_used>=pool THEN RETURN false; END IF;
 END IF;
 UPDATE medicuria_operations.notification_provider_windows SET window_start=minute,used=w.used+1,
  unallocated_used=w.unallocated_used+CASE WHEN allocated THEN 0 ELSE 1 END WHERE provider=p_provider;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION medicuria_operations.notification_allocated_elsewhere(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.take_notification_provider_permit(text,integer,integer,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.notification_allocated_elsewhere(text) TO medicuria_operations_runtime;
GRANT EXECUTE ON FUNCTION medicuria_operations.take_notification_provider_permit(text,integer,integer,boolean) TO medicuria_operations_runtime;
-- Tables created after the cell write fence get its trigger at once (the production migrator repeats this after every run).
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
