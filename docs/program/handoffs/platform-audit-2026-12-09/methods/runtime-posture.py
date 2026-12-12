"""Docker inventory and PostgreSQL metadata only. All SQL connections default to read-only."""
import datetime as dt
import json
from pathlib import Path
import subprocess

def cli(args):
    return subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=45)
def sql(container,db,statement):
    p=cli(['docker','exec','-e','PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=12000',container,'psql','-X','-U','postgres','-d',db,'-qAt','-v','ON_ERROR_STOP=1','-c',statement])
    if p.returncode: return None
    return p.stdout.decode('utf-8','replace').strip()
out={'timeUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'scope':'running synthetic Compose project, database catalogue and public role templates'}
names=cli(['docker','ps','--filter','label=com.docker.compose.project=medicuria-synthetic','--format','{{.Names}}']).stdout.decode().splitlines()
# Use Docker's field projection so secrets in container environments are never retrieved.
template='{"name":{{json .Name}},"imageID":{{json .Image}},"workingDir":{{json (index .Config.Labels "com.docker.compose.project.working_dir")}},"user":{{json .Config.User}},"readOnlyRoot":{{json .HostConfig.ReadonlyRootfs}},"privileged":{{json .HostConfig.Privileged}},"securityOptions":{{json .HostConfig.SecurityOpt}},"ports":{{json .NetworkSettings.Ports}},"mountKinds":[{{range $i,$v:=.Mounts}}{{if $i}},{{end}}{{json $v.Type}}{{end}}]}'
p=cli(['docker','inspect','--format',template,*names])
out['containers']=[json.loads(l) for l in p.stdout.splitlines()]
image_ids=sorted({c['imageID'] for c in out['containers']})
fmt='{"id":{{json .Id}},"revision":{{json (index .Config.Labels "org.opencontainers.image.revision")}}}'
out['images']=[json.loads(l) for l in cli(['docker','image','inspect','--format',fmt,*image_ids]).stdout.splitlines()]
nodes={c:sql(c,'postgres','SELECT pg_is_in_recovery()') for c in names if '-pg-a-' in c or '-pg-b-' in c}
out['recoveryState']=nodes
primary=next(c for c,v in nodes.items() if v=='f')
out['dbVersion']=sql(primary,'postgres','SHOW server_version')
dbs=sql(primary,'postgres',"SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate AND datname <> 'postgres' ORDER BY datname").splitlines()
out['databases']=[]
for db in dbs:
    if not db.endswith('_synthetic_test'): continue
    data=sql(primary,db,"""WITH rel AS (
        SELECT n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity,
        EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attname IN ('cell_id','tenant_id','facility_id','patient_id')) AS scoped
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE c.relkind IN ('r','p') AND NOT c.relispartition AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema')
        SELECT json_build_object('tables',count(*),'scopedByColumnName',count(*) FILTER(WHERE scoped),'enabledScoped',count(*) FILTER(WHERE scoped AND relrowsecurity),'forcedScoped',count(*) FILTER(WHERE scoped AND relforcerowsecurity),'scopeNamedReview',COALESCE(json_agg(nspname||'.'||relname ORDER BY nspname,relname) FILTER(WHERE scoped AND (NOT relrowsecurity OR NOT relforcerowsecurity)),'[]'::json)) FROM rel""")
    row={'database':db,'catalogue':json.loads(data) if data else None}
    if sql(primary,db,"SELECT to_regclass('medicuria_identity.role_profiles') IS NOT NULL")=='t':
        metadata=sql(primary,db,"SELECT coalesce(json_agg(t),'[]') FROM (SELECT DISTINCT profile_code,category,name_en,audiences,permissions FROM medicuria_identity.role_profiles ORDER BY profile_code) t")
        row['installedRoleTemplates']=json.loads(metadata) if metadata else None
    out['databases'].append(row)
roles=sql(primary,'postgres',"""SELECT coalesce(json_agg(t),'[]') FROM (SELECT rolname,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb FROM pg_roles WHERE rolname LIKE '%runtime%' ORDER BY rolname) t""")
out['runtimeNamedRoles']=json.loads(roles) if roles else None
out['finishedUTC']=dt.datetime.now(dt.timezone.utc).isoformat()
dest=Path(__file__).resolve().parents[1]/'evidence/runtime-posture.json'
dest.write_text(json.dumps(out,indent=2)+'\n',encoding='utf-8')
print('Containers',len(names),'images',len(image_ids),'service databases',len(out['databases']))
