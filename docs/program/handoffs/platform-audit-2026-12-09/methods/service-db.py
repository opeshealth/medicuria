"""Run repository Java service tests against isolated PostgreSQL and capture case-level receipts."""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess as sp
import sys
import tempfile
import time
import xml.etree.ElementTree as ET

root=Path.cwd()
head='e9b8f77d232422c19a4dc654d64fb8c0aacca9f2'
dest=Path(__file__).resolve().parents[1]/'evidence/service-db.json'
tmp=Path(tempfile.mkdtemp(prefix='medicuria-audit-services-'))
def now():return dt.datetime.now(dt.timezone.utc).isoformat()
def run(*args,**kwargs):return sp.run(args,stdout=sp.PIPE,stderr=sp.STDOUT,timeout=kwargs.pop('timeout',100),**kwargs)
def gitfile(f):return sp.check_output(['git','show',head+':'+f])
def cid(proc):
    a=proc.stdout.decode(errors='replace').strip()
    if proc.returncode or not re.fullmatch('[a-f0-9]{64}',a):raise RuntimeError('disposable container creation failed')
    return a
lanes=[
 ('privacy-core','PRIVACY','PrivacyPgIntegrationTest,PrivacyEvidenceIssuancePgTest','M32'),
 ('audit-core','AUDIT','AuditPgIntegrationTest','M34'),
 ('clinical-core','CC','RegistrationPgIntegrationTest,EmergencyIntakeHttpPgIntegrationTest,PatientJourneySeamPgIntegrationTest,PatientSafetyStatePgIntegrationTest,AllergyPgIntegrationTest,MedicationPgIntegrationTest,DoseAdministrationPgIntegrationTest,NursingCarePlanPgIntegrationTest,Lab*,Imaging*','M01 M03 M04 M05 M06 M07 M08 M09 M10 M11 M12'),
 ('operations-core','OPS',','.join(s for s in gitfile('tools/pg_required/operations-core.txt').decode().splitlines() if s and not s.startswith('#')),'M14 M15 M19 M21 M22 M23 M25 M27 M29 M31 M36 M37'),
 ('scheduling-core','M02','SchedulingPgIntegrationTest,SchedulingConcurrencyIsolationIntegrationTest,SchedulingBookingFlowRegressionIntegrationTest','M02'),
 ('referrals-core','M16','ReferralPgIntegrationTest,ReferralLifecycleExtensionsIntegrationTest,ReferralEvidenceIssuancePgTest','M16'),
 ('specialty-core','M17','SpecialtyPgIntegrationTest','M17'),
 ('portal-core','PORTAL',None,'M18'),('insurance-core','M20',None,'M20'),
 ('hr-payroll-core','HR',None,'M24'),('nutrition-core','NUTRITION',None,'M26'),
 ('analytics-core','ANALYTICS',None,'M28'),('clinical-content-core','CONTENT',None,'M30'),
 ('integration-management-core','M35','IntegrationPgTest','M35'),('offline-sync-core','OFFLINE',None,'M38'),
 ('cell-lifecycle-core','FLEET',None,'M39'),('reliability-core','RELIABILITY',None,'M40'),
 ('pharmacy-core','PHARMACY',None,'M13')]
if '--supporting' in sys.argv:
    dest=dest.with_name('supporting-db.json')
    lanes=[('staff-signin','SIGNIN',None,'M33'),('programmes-core','PROGRAMMES',None,'PROGRAMMES'),
           ('audit-relay','AUDIT_RELAY',None,'M34'),('analytics-feed','ANALYTICS_FEED',None,'M28'),
           ('privacy-client','PRIVACY',None,'M32'),('content-client','CONTENT',None,'M30')]
if '--clinical-followup' in sys.argv:
    dest=dest.with_name('clinical-followup.json')
    lanes=[('clinical-core','CC','AdtWorkflow*PgIntegrationTest,Bed*PgIntegrationTest,EncounterWorklistPgIntegrationTest,Note*PgIntegrationTest,Observation*PgIntegrationTest,ConsultationEncounterTriagePgIntegrationTest,MedicationPgIntegrationTest,MedicationInteractions*Test,ImagingHttpPgIntegrationTest','M03 M04 M05 M06 M08 M12')]
extra='--additional' in sys.argv
if extra:
    dest=dest.with_name('additional-services.json')
    lanes=[('staff-signin','SIGNIN',None,'M33'),('operations-core','OPS','EvidenceIssuancePgTest,MortuaryEvidenceIssuancePgTest,BillingPgTest,BloodApiPgTest','M15 M19 M22 M23 M27 M29 M31'),
           ('analytics-feed','ANALYTICS_FEED','GeneratedFeedConfigTest','M28')]
if '--clients' in sys.argv:
    dest=dest.with_name('client-retests.json')
    lanes=[('privacy-client','PRIVACY_CLIENT','PrivacyGateHttpIntegrationTest','M32'),
           ('content-client','CONTENT_CLIENT','ContentActivationsHttpIntegrationTest','M30'),
           ('specialty-core','M17',None,'M17')]
specialty=next((arg for arg in ['--m17-install','--m17-typed'] if arg in sys.argv),None)
canonical='--canonical' in sys.argv
if specialty:
    dest=dest.with_name(specialty[2:]+('-named' if '--named-db' in sys.argv else '')+('-canonical' if canonical else '')+'.json')
    selector='PackageInstallerPgIntegrationTest' if specialty=='--m17-install' else 'TypedRecordPgIntegrationTest'
    lanes=[('specialty-core','M17',selector,'M17')]
if '--canonical-services' in sys.argv:
    canonical=True
    dest=dest.with_name('canonical-services.json')
    lanes=[('nutrition-core','NUTRITION','NutritionPgIntegrationTest','M26'),
           ('clinical-core','CC','ImagingConnectedPgIntegrationTest,ImagingHttpPgIntegrationTest,MedicationPgIntegrationTest','M08 M12')]
pharmacyPeer='--pharmacy-peer' in sys.argv
if pharmacyPeer:
    canonical=True
    dest=dest.with_name('pharmacy-peer.json')
    lanes=[('pharmacy-core','PHARMACY','ReleaseAuthorityRealM08PgIntegrationTest','M13')]
if '--reliability-fixture' in sys.argv:
    canonical=True;extra=True
    dest=dest.with_name('reliability-mounted.json' if '--mount-config' in sys.argv else 'reliability-fixture.json')
    lanes=[('reliability-core','RELIABILITY','BackupTargetsContextTest,DomainRulesTest','M40')]
if '--workflow-round' in sys.argv:
    canonical=True;extra=True
    folder=dest.parent.parent/'scenarios'
    dest=folder/'workflow-round-db.json'
    selected=json.loads((folder/'workflow-round-plan.json').read_text(encoding='utf8'))
    catalogue=json.loads((folder/'service-cases.json').read_text(encoding='utf8'))['cases']
    flags={s:f for s,f,_,_ in lanes};flags.update({'staff-signin':'SIGNIN'})
    groups={}
    for module,patterns in selected.items():
        for pattern in patterns:
            cl,token=pattern.split('.')
            matches=[r for r in catalogue if r['testClass']==cl and r['test'].startswith(token)]
            if len(matches)!=1:raise ValueError((module,pattern,len(matches)))
            r=matches[0];gid=r['service'];group=groups.setdefault(gid,{'modules':[],'tests':{}})
            if module not in group['modules']:group['modules'].append(module)
            group['tests'].setdefault(cl,[]).append(r['test'].split('(')[0])
    lanes=[(s,flags[s],','.join(cl+'#'+'+'.join(dict.fromkeys(names)) for cl,names in g['tests'].items()),' '.join(g['modules'])) for s,g in groups.items()]
if '--retry-missing' in sys.argv:
    assert '--workflow-round' in sys.argv
    original=json.loads(dest.read_text(encoding='utf8'))
    assert original.get('finished') and original['head']==head
    recovered=folder/'workflow-round-recovered-xml.json'
    receipts=[original]+([json.loads(recovered.read_text(encoding='utf8'))] if recovered.is_file() else [])
    passed={(c['class'].split('.')[-1],c['test']) for receipt in receipts for lane in receipt['lanes'] for c in lane['cases'] if c['outcome']=='pass'}
    remaining=[]
    for svc,flag,select,mods in lanes:
        groups=[]
        for group in select.split(','):
            cls,terms=group.split('#');needed=[n for n in terms.split('+') if (cls,n) not in passed]
            if needed:groups.append(cls+'#'+'+'.join(needed))
        if groups:remaining.append((svc,flag,','.join(groups),mods))
    lanes=remaining;dest=folder/'workflow-round-retry.json'
if '--workflow-branches' in sys.argv:
    canonical=True;extra=True
    dest=Path(__file__).resolve().parents[1]/'scenarios/workflow-round-branches.json'
    lanes=[
        ('scheduling-core','M02','SchedulingWaitlistExpiryBlockIntegrationTest#offerExpiryBlocksAcceptReleasesOnlyAfterExpiryAndIsAudited,SchedulingPgIntegrationTest#reschedulingAndWaitlistAreRealAtomicWorkflows+duplicateSlotBookingRejectedAndArrivalLifecycleGuarded,SchedulingConcurrencyIsolationIntegrationTest#cancelAndNoShowFreeTheSlotAndTerminalStatesAreFinal','M02'),
        ('operations-core','OPS','OperationsBusinessPgIntegrationTest#m21QualifiedSupplierOrderGoodsReceiptInvoiceMatchAndClosureAreAtomic,StockControlPgTest#transferMovesAvailableStockAtomicallyIsIdempotentAndScopeBound+aDamagedReturnIsNeverAvailableForIssueBeforeOrAfterInspection+issueNoteAndLotTraceAreBuiltFromTheLedgerAndScopeBound+reviewedCountBecomesExactlyOneAdjustmentAndCounterCannotApproveIt','M21 M22'),
    ]
if '--imaging-workflow' in sys.argv:
    canonical=True;extra=True
    dest=Path(__file__).resolve().parents[1]/'scenarios/workflow-round-imaging.json'
    lanes=[('clinical-core','CC','ImagingHttpPgIntegrationTest#fullWorkflowOverRealHttpAndPostgres,ImagingPgIntegrationTest#screeningReferralRoutesToAReviewerWhoIsNotTheRequester+worklistsFollowTheLifecycle+acquisitionRecordsAReferenceAndRefusesWhatDoesNotMatch','M12')]
out={'started':now(),'head':head,'network':'no external network or published ports','lanes':[]}
db=builder=None
pwd=secrets.token_hex(24);rt=secrets.token_hex(24)
def save():dest.write_text(json.dumps(out,indent=2)+'\n',encoding='utf-8')
def sql(dbname,cmd):
    return run('docker','exec','-i',db,'psql','-U','postgres','-d',dbname,'-XAtq','-v','ON_ERROR_STOP=1',input=cmd)
try:
    db=cid(run('docker','run','--rm','--network','none','--cpus','1','--memory','750m','--tmpfs','/var/lib/postgresql:rw,size=450m','-e','POSTGRES_PASSWORD','-d','postgres:18.6',env=dict(os.environ,POSTGRES_PASSWORD=pwd)))
    builder=cid(run('docker','run','--rm','--network','container:'+db,'--cpus','1.5','--memory','1200m','-v',f'{Path.home()/".m2/repository"}:/cache:ro','-d','maven:3.9-eclipse-temurin-25','sleep','infinity'))
    for i in range(45):
        if not run('docker','exec',db,'pg_isready','-h','127.0.0.1','-U','postgres').returncode:break
        time.sleep(1)
    # Use Linux-side build files. The tested source is always the pinned Git tree.
    gitargs=['git','-c','core.autocrlf=false','-c','core.eol=lf'] if canonical else ['git']
    content=sp.check_output(gitargs+['archive','--prefix=audit/',head,'services','tools','contracts','registers','packages/offline-device-sdk']+(['deploy','.github'] if extra else [])+(['apps/web/app/ui/printables'] if canonical else []))
    if run('docker','cp','-',builder+':/tmp',input=content,timeout=180).returncode:raise RuntimeError('source copy failed')
    if '--imaging-workflow' in sys.argv:
        path='services/clinical-core/src/it/java/org/medicuria/imaging/ImagingHttpPgIntegrationTest.java'
        raw=gitfile(path);lines=raw.decode().splitlines(keepends=True)
        found=[j for j,line in enumerate(lines) if 'var cfg=call("GET","/api/v1/imaging/config/screening-protocols"' in line and 'nested' in line];assert len(found)==1
        # Each GET must match the content independently submitted and activated for its own configuration kind.
        original=lines[found[0]]
        lines[found[0]]=r'''   var cfg=call("GET","/api/v1/imaging/config/screening-protocols",tok("REQ"),null);
   assertEquals(200,cfg.statusCode());assertTrue(cfg.body().contains("\"status\":\"ACTIVE\"")&&cfg.body().replaceAll("\\s","").contains("\"questions\":[\"q1\"]"));
   var tpl=call("GET","/api/v1/imaging/config/report-templates",tok("REQ"),null);
   assertEquals(200,tpl.statusCode());assertTrue(tpl.body().contains("\"status\":\"ACTIVE\"")&&tpl.body().replaceAll("\\s","").contains("\"nested\":{\"a\":[1,2]}"));
'''
        updated=''.join(lines).encode();local=tmp/'ImagingHttpPgIntegrationTest.java';local.write_bytes(updated)
        if run('docker','cp',str(local),builder+':/tmp/audit/'+path).returncode:raise RuntimeError('isolated fixture update failed')
        out['fixtureCorrection']={'file':path,'sourceSHA256':hashlib.sha256(raw).hexdigest(),'auditFixtureSHA256':hashlib.sha256(updated).hexdigest(),'originalLine':found[0]+1,'originalAssertion':original.strip(),'replacement':lines[found[0]].strip(),'productionSourceModified':False};save()
    if '--mount-config' in sys.argv:
        if run('docker','exec',builder,'mkdir','-p','/etc/medicuria/backup').returncode:raise RuntimeError('test configuration directory unavailable')
        for f in ['targets.yml','server-health.yml']:
            if run('docker','exec',builder,'cp','/tmp/audit/deploy/synthetic/backup/'+f,'/etc/medicuria/backup/'+f).returncode:raise RuntimeError('synthetic mount fixture failed')
    for i,(service,flag,selector,modules) in enumerate(lanes):
        name=('medicuria_'+specialty[2:].replace('-','_')+'_ci' if specialty and '--named-db' in sys.argv else 'audit_'+str(i))
        row={'service':service,'modulesInScope':modules.split(),'selector':selector or 'default test suite','started':now(),'cases':[]}
        out['lanes'].append(row);save()
        try:
            if sql('postgres',f'CREATE DATABASE {name}'.encode()).returncode:raise RuntimeError('database create failed')
            prefix='MEDICURIA_'+flag
            settings={prefix+'_PG_TEST':'1',prefix+'_TEST_JDBC_URL':'jdbc:postgresql://127.0.0.1:5432/'+name,prefix+'_TEST_ADMIN_JDBC_URL':'jdbc:postgresql://127.0.0.1:5432/'+name,prefix+'_TEST_ADMIN_USER':'postgres',prefix+'_TEST_ADMIN_PASSWORD':pwd}
            if flag=='SIGNIN':
                settings.update({prefix+'_TEST_USER':'postgres',prefix+'_TEST_PASSWORD':pwd})
            if flag=='M17' and '--clients' in sys.argv:
                settings.update({prefix+'_INSTALL_PG_TEST':'1',prefix+'_TYPED_PG_TEST':'1'})
            if specialty:
                settings[prefix+'_INSTALL_PG_TEST']='1' if specialty=='--m17-install' else '0'
                settings[prefix+'_TYPED_PG_TEST']='1' if specialty=='--m17-typed' else '0'
                for label,role in [('RUNTIME','medicuria_specialty_runtime'),('INSTALLER','medicuria_specialty_installer'),
                                   ('TYPED_WRITER','medicuria_specialty_typed_writer'),('TYPED_COMMISSIONER','medicuria_specialty_typed_commissioner'),
                                   ('MIGRATOR','medicuria_m17_test_migrator')]:
                    if sql(name,f"CREATE ROLE {role} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '{rt}'".encode()).returncode:raise RuntimeError('restricted M17 role creation failed')
                    settings[prefix+'_TEST_'+label+'_PASSWORD']=rt
            if flag=='FLEET':settings['MEDICURIA_FLEET_ROUTING_KEY']=secrets.token_hex(32)
            if flag in ('CC','OPS'):
                roles=['medicuria_operations_runtime'] if flag=='OPS' else ['medicuria_clinical_runtime','medicuria_outbox_dispatcher','medicuria_lookup_indexer']
                settings.update({prefix+'_TEST_DB_USER':roles[0],prefix+'_TEST_DB_PASSWORD':rt})
                if flag=='OPS' and extra:
                    roles.append('medicuria_operations_evidence_issuer')
                    settings.update({prefix+'_TEST_ISSUER_JDBC_URL':settings[prefix+'_TEST_JDBC_URL'],prefix+'_TEST_ISSUER_USER':roles[-1],prefix+'_TEST_ISSUER_PASSWORD':rt})
                if flag=='CC':settings.update({prefix+'_TEST_INDEXER_USER':roles[2],prefix+'_TEST_INDEXER_PASSWORD':rt})
                for role in roles:
                    if sql(name,f"CREATE ROLE {role} LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '{rt}'".encode()).returncode:raise RuntimeError('runtime role creation failed')
                base='services/'+service+'/db/'
                names=sp.check_output(['git','ls-tree','-r','--name-only',head,base],text=True).splitlines()
                migrations=[n for n in names if re.fullmatch(base+r'migration/V\d+__.*\.sql',n)]
                if flag=='CC' or extra:migrations += [n for n in names if re.fullmatch(base+r'runtime-authority/R\d+__.*\.sql',n)]
                applied=sql(name,b'\n'.join(b'\\echo '+Path(f).name.encode()+b'\n'+gitfile(f) for f in migrations))
                if applied.returncode:
                    lines=applied.stdout.decode(errors='replace').splitlines()
                    row['migrationDiagnostic']=next((l[:220] for l in reversed(lines) if 'ERROR:' in l),'migration error')
                    raise RuntimeError('schema preparation failed')
            if flag=='CC' and canonical:
                if sql(name,f"CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '{rt}'".encode()).returncode:raise RuntimeError('scheduling peer role unavailable')
                peerFiles=sp.check_output(['git','ls-tree','-r','--name-only',head,'services/scheduling-core/db/migration'],text=True).splitlines()
                if sql(name,b'\n'.join(gitfile(f) for f in peerFiles if f.endswith('.sql'))).returncode:raise RuntimeError('scheduling peer migrations failed')
                buildPeer=run('docker','exec','-w','/tmp/audit/services/scheduling-core','-e','MAVEN_OPTS=-Xmx450m',builder,'mvn','-o','-B','-ntp','-Dmaven.repo.local=/cache','-DskipTests','package',timeout=240)
                row['schedulingPeerPackageExit']=buildPeer.returncode
            if pharmacyPeer:
                if sql('postgres',b'CREATE DATABASE cc_ci').returncode:raise RuntimeError('separate clinical peer database unavailable')
                for role in ['medicuria_clinical_runtime','medicuria_outbox_dispatcher','medicuria_lookup_indexer']:
                    if sql('cc_ci',f"CREATE ROLE {role} LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '{rt}'".encode()).returncode:raise RuntimeError('clinical peer role unavailable')
                files=sp.check_output(['git','ls-tree','-r','--name-only',head,'services/clinical-core/db'],text=True).splitlines()
                migrations=[f for f in files if re.search(r'/migration/V\d+__.*\.sql$',f)]+[f for f in files if re.search(r'/runtime-authority/R\d+__.*\.sql$',f)]
                if sql('cc_ci',b'\n'.join(gitfile(f) for f in migrations)).returncode:raise RuntimeError('clinical peer migrations failed')
                work='/tmp/audit/services/clinical-core'
                buildPeer=run('docker','exec','-w',work,'-e','MAVEN_OPTS=-Xmx450m',builder,'mvn','-o','-B','-ntp','-Dmaven.repo.local=/cache','test-compile','dependency:build-classpath','-Dmdep.outputFile=target/it.cp','-Dmdep.includeScope=test',timeout=290)
                if buildPeer.returncode:raise RuntimeError('clinical release peer build failed')
                cp=run('docker','exec','-w',work,builder,'cat','target/it.cp').stdout.decode().strip()
                url='jdbc:postgresql://127.0.0.1:5432/cc_ci'
                settings.update({'MEDICURIA_M13_M08_HARNESS_CP':work+'/target/test-classes:'+work+'/target/classes:'+cp,'MEDICURIA_CC_PG_TEST':'1','MEDICURIA_CC_TEST_JDBC_URL':url,'MEDICURIA_CC_TEST_ADMIN_JDBC_URL':url,'MEDICURIA_CC_TEST_ADMIN_USER':'postgres','MEDICURIA_CC_TEST_ADMIN_PASSWORD':pwd,'MEDICURIA_CC_TEST_DB_USER':'medicuria_clinical_runtime','MEDICURIA_CC_TEST_DB_PASSWORD':rt,'MEDICURIA_CC_TEST_INDEXER_USER':'medicuria_lookup_indexer','MEDICURIA_CC_TEST_INDEXER_PASSWORD':rt})
            args=['docker','exec','-w','/tmp/audit/services/'+service,'-e','MAVEN_OPTS=-Xmx450m']
            for k in settings:args+=['-e',k]
            args += [builder,'mvn','-o','-B','-ntp','-Dmaven.repo.local=/cache','-DargLine=-Xmx260m']
            if selector:args+=['-Dtest='+selector]
            goals=['test']
            if flag=='SIGNIN' and extra:
                plug='org.apache.maven.plugins:maven-'
                goals=[plug+'resources-plugin:3.3.1:resources',plug+'compiler-plugin:3.13.0:compile',
                       plug+'resources-plugin:3.3.1:testResources',plug+'compiler-plugin:3.13.0:testCompile',
                       plug+'surefire-plugin:3.5.2:test']
                row['buildGoals']=goals
            p=run(*args,*goals,env=dict(os.environ,**settings),timeout=550)
            log=p.stdout.decode(errors='replace').replace(pwd,'[redacted]').replace(rt,'[redacted]')
            (tmp/(service+'.log')).write_text(log,encoding='utf-8')
            row['mavenExit']=p.returncode
            # docker cp handles literal Windows paths and avoids glob expansion.
            local=tmp/(service+'-reports')
            run('docker','cp',builder+':/tmp/audit/services/'+service+'/target/surefire-reports',str(local))
            for file in local.glob('TEST-*.xml'):
                for c in ET.parse(file).iter('testcase'):
                    status=next((k for k in ['failure','error','skipped'] if c.find(k) is not None),'pass')
                    row['cases'].append({'class':c.get('classname'),'test':c.get('name'),'outcome':status})
            if not row['cases']: row['buildDiagnostic']=next((l[:220] for l in log.splitlines() if '[ERROR]' in l),'no test receipt')
        except Exception as e: row['error']=type(e).__name__+': '+str(e)[:120]
        finally:
            sql('postgres',f'DROP DATABASE IF EXISTS {name} WITH (FORCE)'.encode())
            row['finished']=now();save();print(service,len(row['cases']),row.get('mavenExit'),flush=True)
except Exception as e:out['error']=type(e).__name__+': '+str(e)[:180]
finally:
    for tag,c in [('builder',builder),('database',db)]:
        if c:out[tag+'Removed']=run('docker','rm','-f','-v',c).returncode==0
    out['finished']=now();save()
