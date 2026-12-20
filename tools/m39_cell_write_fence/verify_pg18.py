#!/usr/bin/env python3
"""Run the M39 cell write fence of every service against a disposable PostgreSQL 18.6 container (synthetic values only).

  verify_pg18.py --container NAME [service ...]

Each service gets its own database, migrated by a login without superuser rights as in production. Every table the runtime login may insert into is probed with
that login. Nothing but the named container is used, and every database is dropped again. The container must hold no other data: roles are created in it.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import generate  # noqa: E402

ROOT = generate.ROOT
CELL, TARGET, FACILITY = (f'{n}a390000-0000-4000-8000-000000000001' for n in '123')
ROUTE = 'm39-verify.synthetic'
RESTRICTED = 'LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS'
PROBE = r"""
CREATE FUNCTION pg_temp.probe(body text) RETURNS text LANGUAGE plpgsql AS $p$
BEGIN EXECUTE body; RETURN 'written'; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $p$;
SELECT r, count(*) FROM (SELECT pg_temp.probe(format('INSERT INTO %1$s(%2$I) SELECT %2$I FROM %1$s WHERE false',c.oid::regclass,
  (SELECT a.attname FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated='' AND a.attidentity=''
    AND has_column_privilege(c.oid,a.attnum,'INSERT') AND has_column_privilege(c.oid,a.attnum,'SELECT') ORDER BY a.attnum LIMIT 1))) AS r
 FROM pg_class c WHERE c.relnamespace='%s'::regnamespace AND c.relkind IN ('r','p') AND has_any_column_privilege(c.oid,'INSERT') AND has_any_column_privilege(c.oid,'SELECT')) x GROUP BY 1;
"""


class Failed(Exception):
    pass


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--container', required=True)
    parser.add_argument('services', nargs='*')
    options = parser.parse_args()

    def psql(sql: str, db: str = 'postgres', user: str = 'postgres', declare: str = '') -> str:
        done = subprocess.run(['docker', 'exec', '-i', '-e', f'PGOPTIONS={declare}', options.container, 'psql', '-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1', '-U', user, '-d', db],
                              input=sql.encode(), capture_output=True, timeout=300)
        if done.returncode:
            raise Failed(done.stderr.decode('utf-8', 'replace').strip()[-600:])
        return done.stdout.decode().strip()

    version = psql('SHOW server_version')
    if not version.startswith('18.6'):
        raise SystemExit(f'PostgreSQL 18.6 required, found {version}')

    def role(name: str, attributes: str) -> None:
        psql(f"DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='{name}') THEN CREATE ROLE {name} {attributes}; END IF; END $$;")

    role('m39_verify_migrator', 'LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION BYPASSRLS')
    role('medicuria_cell_epoch_worker', RESTRICTED)
    failed = 0
    for service in options.services or list(generate.SERVICES):
        number, data, _, _ = generate.SERVICES[service]
        fence, db = data + '_fence', 'm39_verify_' + service.replace('-', '_')
        base = ROOT / 'services' / service / 'db'
        # Numeric version order, as the migrator applies them (V1010 after V518).
        version = lambda f: int(re.match(r'[VR](\d+)', f.name).group(1))
        files = sorted((base / 'migration').glob('V*.sql'), key=version) + sorted((base / 'runtime-authority').glob('R*.sql'), key=version)
        sql = {f.name: generate.lf(f) for f in files}
        runtime = data + '_runtime'
        for name in set(re.findall(r"rolname\s*=\s*'([a-z_0-9]+)'", ' '.join(sql.values()))) | {runtime}:
            role(name, RESTRICTED)
        psql(f'DROP DATABASE IF EXISTS {db} WITH (FORCE)')
        psql(f'CREATE DATABASE {db} OWNER m39_verify_migrator')
        probe = PROBE.replace('%s\'::regnamespace', data + "'::regnamespace")
        ours = f'-c app.m39_cell_id={CELL} -c app.m39_cell_placements={ROUTE}=5'
        new = f'-c app.m39_cell_id={TARGET} -c app.m39_cell_placements={ROUTE}=6'

        def writes(declare: str, facility: bool = True) -> str:
            scope = f"SELECT set_config('medicuria.facility','{FACILITY}',false) \\g /dev/null\n" if facility else ''
            return psql(scope + probe, db, runtime, declare)

        def expect(what: str, got: str, want: str) -> None:
            if not re.fullmatch(want, got):
                raise Failed(f'{what}: expected {want}, got {got}')

        def deliver(order: int, cell: str, epoch: int, state: str, user: str = 'medicuria_cell_epoch_worker') -> str:
            return psql(f"SELECT {fence}.m39_deliver_cell_order('00000000-0000-4000-8000-{order:012d}',{order},'{ROUTE}','{cell}',{epoch},{order},'{state}')", db, user)

        try:
            for name, text in sql.items():
                try:
                    psql(text, db, 'm39_verify_migrator')
                except Failed as e:
                    raise Failed(f'{name}: {e}') from None
            tables = psql(f"SELECT count(*) FROM pg_class WHERE relnamespace='{data}'::regnamespace AND relkind IN ('r','p')", db)
            expect('coverage', psql(f"SELECT count(*) FROM pg_trigger WHERE tgname='m39_cell_write_fence'", db), tables)
            standalone = writes('')
            expect('standalone', standalone, r'written\|[1-9]\d*')
            probed = standalone.split('|')[1]
            expect('declared without a placement', writes(ours), r'cell_placement_not_provisioned\|' + probed)
            psql(f'CREATE TABLE {data}.m39_late_table(id int)', db, 'm39_verify_migrator')
            psql(f"INSERT INTO {fence}.m39_cell_route_fence(route_key,cell_id,facility_id,placement_epoch,directory_version,state) VALUES ('{ROUTE}','{CELL}','{FACILITY}',5,1,'ACTIVE')", db, 'm39_verify_migrator')
            expect('late table', psql(f'SELECT count(*) FROM {fence}.m39_unfenced_tables()', db), '0')
            expect('undeclared process', writes(''), r'cell_placement_undeclared\|' + probed)
            expect('the active cell', writes(ours), r'written\|' + probed)
            expect('an unscoped worker of the active cell', writes(ours, facility=False), r'written\|' + probed)
            psql(generate.lf(ROOT / 'services/cell-lifecycle-core/db/cell-ingress/R001__cell_epoch_worker_authority.sql'), db, 'm39_verify_migrator')
            for denied in (f'SELECT * FROM {fence}.m39_cell_route_fence', f'SELECT * FROM {fence}.m39_cell_fence_receipts', f'SELECT {fence}.m39_attach_cell_write_fence()'):
                try:
                    psql(denied, db, 'medicuria_cell_epoch_worker')
                    raise Failed(f'the epoch worker was allowed: {denied}')
                except Failed as e:
                    if 'permission denied' not in str(e):
                        raise
            try:
                deliver(1, CELL, 5, 'FENCED', runtime)
                raise Failed('the runtime login may deliver an order')
            except Failed as e:
                if 'permission denied' not in str(e):
                    raise
            # The race: a transaction that already wrote keeps the cell open until it commits; the fence waits for it.
            hold = probe.strip() + "\nSELECT pg_sleep(4);\nCOMMIT;"
            with ThreadPoolExecutor(1) as pool:
                writer = pool.submit(psql, f"BEGIN; SELECT set_config('medicuria.facility','{FACILITY}',true) \\g /dev/null\n" + hold, db, runtime, ours)
                for _ in range(40):
                    if psql(f"SELECT count(*) FROM pg_stat_activity WHERE datname='{db}' AND query LIKE 'SELECT pg_sleep%'") == '1':
                        break
                    time.sleep(0.1)
                else:
                    raise Failed('the open write transaction was not observed')
                receipt = deliver(2, CELL, 5, 'FENCED')
                finished = psql(f"SELECT count(*) FROM pg_stat_activity WHERE datname='{db}' AND query LIKE 'SELECT pg_sleep%' AND state='active'")
                expect('the writer in flight', writer.result().splitlines()[0], r'written\|' + probed)
                expect('the fence waited', finished, '0')
            if f'"covered_tables": {int(tables) + 1}' not in receipt or '"applied_state": "FENCED"' not in receipt:
                raise Failed('unexpected receipt ' + receipt)
            expect('the fenced cell', writes(ours), r'cell_fenced\|' + probed)
            deliver(3, TARGET, 6, 'ACTIVE')
            expect('a stale process after the switch', writes(ours), r'cell_placement_stale\|' + probed)
            expect('the new cell', writes(new), r'written\|' + probed)
            psql(sql[f'{number}__m39_cell_write_fence.sql'], db, 'm39_verify_migrator')
            expect('the fence after the migration is applied again', writes(ours), r'cell_placement_stale\|' + probed)
            print(f'PASS {service}: {tables} tables fenced, {probed} writable by {runtime} probed in 8 states, race and late table included', flush=True)
        except Failed as e:
            failed += 1
            print(f'FAIL {service}: {e}', flush=True)
        finally:
            psql(f'DROP DATABASE IF EXISTS {db} WITH (FORCE)')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
