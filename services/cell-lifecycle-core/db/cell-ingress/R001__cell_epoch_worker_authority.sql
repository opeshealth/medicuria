-- M39 cell epoch worker authority. Apply in every fenced database of a hospital cell, as the migration owner of that database, after its migrations.
-- The deployment creates medicuria_cell_epoch_worker with its own credential: LOGIN NOINHERIT, no superuser, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION.
-- The worker may only deliver a placement order. It gets no table, so it cannot read hospital data, the fence or the receipts.
-- Never grant this role to a service login, and never apply this file for a hospital that is not part of a cell fleet.
DO $authority$
DECLARE delivery text;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_cell_epoch_worker' AND rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit)) THEN
  RAISE EXCEPTION 'provision the restricted login medicuria_cell_epoch_worker first';
 END IF;
 SELECT n.nspname INTO STRICT delivery FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proname='m39_deliver_cell_order';
 EXECUTE format('GRANT USAGE ON SCHEMA %I TO medicuria_cell_epoch_worker',delivery);
 EXECUTE format('GRANT EXECUTE ON FUNCTION %I.m39_deliver_cell_order(uuid,bigint,text,uuid,bigint,bigint,text) TO medicuria_cell_epoch_worker',delivery);
END $authority$;
