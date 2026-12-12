"""Build the execution appendix from persisted case outcomes. Never credit a skipped or absent case."""
from collections import Counter
import json
from pathlib import Path
import re
import tempfile
import xml.etree.ElementTree as ET

base=Path(__file__).resolve().parents[1]
ev=base/'evidence'
def load(name):
    return json.loads((ev/(name+'.json')).read_text(encoding='utf-8-sig'))
def summary(c):
    labels = {'pass':'passed', 'failure':'failed', 'fail':'failed', 'error':'errored', 'skip':'skipped'}
    return ', '.join(f'{v} {labels.get(k,k)}' for k,v in c.items() if v) or 'no case receipt'

sources=['service-db','supporting-db','clinical-followup','additional-services','client-retests','m17-install','m17-typed','m17-install-named','m17-typed-named','m17-install-named-canonical','m17-typed-named-canonical','canonical-services','pharmacy-peer','reliability-fixture','reliability-mounted']
ordered={}
rows=[]
for source in sources:
    if not (ev/(source+'.json')).exists():continue
    for lane in load(source)['lanes']:
        c=Counter(i['outcome'] for i in lane['cases'])
        for i in lane['cases']:
            key=(lane['service'],i['class'],i['test'])
            ordered.setdefault(key,[]).append((lane['started'],source,i['outcome']))
        rows.append((lane['started'],source,lane,c))
latest={k:sorted(v)[-1][2] for k,v in ordered.items()}
for k in list(latest):
    if not k[2] and any(key[:2]==k[:2] and key[2] and max(v)[0]>max(ordered[k])[0] for key,v in ordered.items()):
        del latest[k]
failnotes={}
for directory in Path(tempfile.gettempdir()).glob('medicuria-audit-services-*'):
    for folder in directory.glob('*-reports'):
        for f in folder.glob('TEST-*.xml'):
            for item in ET.parse(f).iter('testcase'):
                issue=next((item.find(k) for k in ['failure','error'] if item.find(k) is not None),None)
                if issue is None:continue
                raw=issue.get('message',''); name=item.get('name','')
                detail='The fixture did not satisfy its assertion. See the named test and case receipt.'
                status=re.search(r'expected: <(-?\d+)> but was: <(-?\d+)>',raw,re.I)
                http=re.search(r'Status expected:<([0-9]{3})> but was:<([0-9]{3})>',raw)
                if status:detail=f'Assertion expected {status[1]} and observed {status[2]}. Verify the expected count or state against the current schema.'
                if name=='lostIssueResponseReplaysTheSameTicket' and status:detail='The test expected one issued release ticket after a lost response. The observed count was zero.'
                if name=='vocabulary' and folder.name.startswith('reliability-core'):detail='The test expected 22 reliability permissions. The permission vocabulary contained 24. Reconcile the new permissions and their coverage.'
                if http:detail=f'The workflow expected HTTP {http[1]} and received HTTP {http[2]}.'
                if 'interaction_review_required' in raw:detail='The medication interaction review was required before the scenario could reach its intended assertions.'
                if 'fullWorkflowOverRealHttpAndPostgres'==name:detail='The active imaging configuration response missed the test’s expected serialized JSON substring. The end-to-end workflow stopped there.'
                if 'medicuria_schedule_runtime' in raw and 'does not exist' in raw:detail='The audit harness lacked the packaged scheduling peer’s runtime role. The connected M02/M12 test was inconclusive.'
                if 'audit tables with no relay decision' in raw:detail='The relay coverage check listed consultation_audit, medicuria_signin.audit and public.statistics_record_read_audit without forwarding or exclusion decisions.'
                if 'capability_denied' in (issue.text or ''):detail='The command was denied on capabilities before the test reached its expected domain outcome.'
                if 'no_active_content' in raw and 'content_unavailable' in raw:detail='The content client withheld data with content_unavailable. The case expected no_active_content.'
                if 'NoSuchFileException' in (issue.text or '') or 'FileNotFoundException' in (issue.text or ''):detail='A repository file required by the test was missing in the isolated service checkout. This is an inconclusive fixture result.'
                if "'url' not set" in (issue.text or ''):detail='A peer database URL was absent from the first fixture.'
                key=(folder.name[:-8],item.get('classname'),name)
                timestamp=f.stat().st_mtime
                if key not in failnotes or timestamp>=failnotes[key][0]:
                    failnotes[key]=(timestamp,detail)
bad=[{'service':k[0],'class':k[1],'case':k[2],'outcome':outcome,'diagnostic':failnotes.get(k,(0,'Case-level assertion remained unresolved.'))[1],'runs':[{'source':s,'outcome':o} for _,s,o in sorted(ordered[k])]} for k,outcome in latest.items() if outcome in ('failure','error')]
(ev/'unresolved-service-cases.json').write_text(json.dumps(bad,indent=2)+'\n')
report=['# Executed checks and evidence boundaries','',
    'This appendix records what was executed on 9 December. Each service receipt includes the source commit, service, selector, outcome and timestamps. The Java suites include service, HTTP, PostgreSQL and unit cases. A row for a service running beside PostgreSQL does not imply that every test used the database. A case absent from the receipts has no result.','',
    'The first Java and Go runs used exports of the pinned Git tree made on Windows. Git applied working-tree line endings in that environment. The byte-sensitive specialty checks were rerun with canonical LF exports or original Git blobs. The local Node and Python checks included the concurrent uncommitted workspace changes. Installed-browser checks apply to the observed image. [Source snapshots](evidence/source-snapshots.json) · [Runtime images](evidence/runtime-posture.json)','',
    '## Service and database checks','',
    f"Across the Java service runs, the latest available outcome for each distinct service/class/test-name key was {summary(Counter(latest.values()))}. There were {sum(len(v) for v in ordered.values())} case executions before collapsing repeated names. Counts are engineering evidence on pinned source. They do not represent accepted clinical scenarios.",'',
    '| Service | Modules or area | Run and evidence | Executed cases | Maven exit |','| --- | --- | --- | --- | ---: |']
for _,s,l,c in sorted(rows):
    report.append(f"| {l['service']} | {', '.join(l['modulesInScope'])} | [{s}](evidence/{s}.json) | {summary(c)} | {l.get('mavenExit','no exit recorded')} |")
report+=['','The supplemental operations rerun configured the restricted evidence-issuer identity and its authority migrations. In the first run twelve evidence-issuance cases failed before their intended assertions because the issuer connection was absent. The later receipt gives the result with the issuer configured. The analytics feed rerun included deployment files that were absent on the first pass. The staff sign-in rerun used available explicit Maven build plugins with the original product source and dependencies. [Corrected fixtures](evidence/additional-services.json)','',
    'The M33 database-identity and facility role-profile suites ran separately. All ten checks passed on a private PostgreSQL 18.6 instance. M19’s independent refund test also passed on its own clean build and database. These particular controls have direct service evidence. [M33 database tests](evidence/identity-db.json) · [M19 refund test](evidence/refund-db.json)','',
    '## Unresolved service cases','',
    '| Service and case | Last outcome | Evidence and interpretation |','| --- | --- | --- |']
for r in sorted(bad,key=lambda v:(v['service'],v['class'],v['case'])):
    report.append(f"| {r['service']} · {r['class'].split('.')[-1]} · {r['case'].replace('|',' / ')} | {r['outcome']} | {r['diagnostic']} [Receipt](evidence/{r['runs'][-1]['source']}.json) |")
report+=['','[Machine-readable unresolved cases](evidence/unresolved-service-cases.json)','',
    '## Web, Python and platform checks','',
    '| Check | Result |','| --- | --- |',
    '| Module-named Node tests on the local checkout | 690 passed, one skipped. The file-level receipt identifies the exact suite for each module. [Cases](evidence/module-node.txt) · [Per-file counts](evidence/module-node-by-file.json) |',
    '| Module-named Python tests on the local checkout | 198 passed and three failed out of 201. The failing checks cover two uncontracted mortuary reads and two fleet write-fence contract discrepancies. [Case outcomes](evidence/module-python.json) |',
    '| Targeted Node security checks | Initial run 233 passed, three failed, two skipped. Two mobile-shell failures passed after enabling the POSIX utilities required by those tests on Windows. The facility-image regression still failed locally. The pinned GitHub version passed the same check. [First run](evidence/security-tests.txt) · [Mobile recheck](evidence/mobile-controls-retest.txt) · [GitHub check](evidence/github-display-test.json) |',
    '| Patient/staff mobile privacy tests | 17 passed. Generated release packages and real-device recording or screenshot behavior were not exercised. [Cases](evidence/mobile-privacy-tests.txt) |',
    f"| Supporting application checks | {sum(r['passed'] for r in load('supporting-tests'))} passed across deployment-manager contracts, accessibility components, navigation, programme and print tests. [File outcomes](evidence/supporting-tests.json) |",
    '| Acceptance reconciliation | Two commands passed and two failed. Counts in an evidence register do not constitute clinical acceptance. [Command output](evidence/acceptance-checks.json) |','',
    '## Installed browser coverage','',
    'Chrome exercised every published demo card and every registered canonical screen using synthetic roles. The primary route sweep observed reads for 650 milliseconds after navigation. The targeted follow-up observed seven affected or sensitive screens for 4.5 seconds in English at 1,440 px and French at 390 px. Main language matched the request and no horizontal overflow was observed in these fourteen visits. Source and browser observations preserve stable IDs and omit patient text and session credentials. [All cards](evidence/demo-role-homes.json) · [All screens](evidence/demo-screens.json) · [Targeted repeat visits](evidence/targeted-ui.json)','',
    'Fifty-one of 58 registered programme URLs returned HTTP 200 and seven returned 404. For the lock screen, a normal receptionist session signed out successfully. Returning to the previously authenticated home redirected to login. [Programme and lock results](evidence/programme-ui.json)','']
if (ev/'print-previews.json').exists():
    p=load('print-previews')
    report+=[f"Of {p['catalogue']} structured blank templates, {len(p['rows'])} were visited. {sum(bool(x.get('blankPdf')) for x in p['rows'])} produced a correctly identified, watermarked blank PDF after the checker verified that the sheet contained no inputs. Only outcome flags and digests were retained. This check does not test the signing, issuance, billing or recipient of a patient-specific document. [Per-template results](evidence/print-previews.json)",'']
if (ev/'document-previews.json').exists():
    p=load('document-previews')
    report+=[f"The separate hospital document catalogue contains {p['catalogue']} entries. {sum(bool(x.get('identity')) for x in p['rows'])} visited pages identified the expected template. The sample-to-blank UI switch was observed in the blank state on {sum(bool(x.get('blankSelected')) for x in p['rows'])}. These are synthetic preview controls. [Document template results](evidence/document-previews.json)",'']
if (ev/'management.json').exists():
    src='management-retest' if (ev/'management-retest.json').exists() else 'management'
    p=load(src);g=Counter(r['Action'] for r in p.get('goTests',[]))
    report+=[f"Separate deployment-manager checks used a temporary source tree. Go tests and named subtests recorded {summary(g)} after the available repository fixtures were mounted. The Windows executable and web builds returned {p.get('windowsBuildExit','no result')} and {p.get('uiBuildExit','no result')}. The real Go-server/Chrome suite returned {p.get('browserExit','no result')}, with {p.get('browser',{}).get('passedScenarioAssertions',p.get('browser',{}).get('completedAssertions','no count'))} assertions completed. The source register contains 42 management views. No host change or production cluster operation was authorized by this audit. [Initial run](evidence/management.json) · [Latest management result](evidence/{src}.json)",'']
    if p.get('browserFailureLines')==['86']:
        report+=['On two attempts the management browser suite reached the database-unavailable check. On the second run it stopped where it parses the displayed hardware discovery region as JSON. Later wizard, restart and draft assertions did not execute. This is an open browser-test contract, with no evidence of a hardware outage. [Browser scenario source](../../../../apps/deployment-manager/tests/go-server.browser.mjs)','']
if (ev/'package-review.json').exists():
    p=load('package-review');diff=sum(x['canonicalSHA256']!=x['workspaceSHA256'] for x in p['drafts'])
    report+=[f"The independent package-review rerun supplied the exact Git blob bytes to the Go verifier. {diff} specialty draft files differed between Git and the Windows checkout. The Go result on the canonical bytes was {summary(Counter(r['Action'] for r in p['cases']))}, exit {p.get('exit')}. Use the canonical bytes when checking signed package integrity. [Hashes and case outcomes](evidence/package-review.json)",'']
report+=['## Data flows and unverified outcomes','',
    '| Boundary | Evidence actually obtained | Still open |','| --- | --- | --- |',
    '| Staff or patient browser to service | Auth/session, patient and encounter disclosure, origin/CSRF and role tests. Demo sign-ins and role-specific reads. | Every patient-assignment/consent combination, an operational hospital identity provider, staff revocation across devices and every export recipient. |',
    '| Service to database and downstream audit | Catalogue RLS/role inspection, restricted service tests, refund separation, service-specific workflow outcomes and the audit relay coverage check. | All data partitions and runtime users, clinical sign-off, delivery and retention of every external audit event. |',
    '| Patient app, devices, notifications and integrations | Mobile app configuration and source controls, selected device, notification, imaging and interoperability suites. | Deployed binary/device controls, PACS or equipment validation, notification preview privacy on actual phones and downstream partner controls. |',
    '| Print, analytics, files and logs | Template assertions, synthetic marker and credential signature checks in bounded data, database dump permissions and hashes. | Historical downstream copies, free-text PHI, all retention periods, real printing and handling by recipients. |',
    '| Recovery and operational continuity | Twenty-one logical dumps restored with diagnostic prerequisites. Encrypted local-provider PITR exercised 5,000 synthetic rows after source destruction. | Independent custody, real key and object providers, restoration of all identities and external artifacts, site failover, clinical reconciliation and hospital-scale RPO/RTO. |','',
    'The role-profile, screen and service receipts support module-level review. The 64 source design journeys, 19 auxiliary surfaces, 182 governed settings, overlapping 304/376 document registers and 1,518 design scenarios remain independently traceable in the discovery register. Neither a successful screen visit nor a source-level test advances an individual scenario’s clinical acceptance. [Complete coverage register](../platform-audit-plan-2026-12-09/coverage.json) · [Module dossiers](MODULES.md) · [Account review](ACCOUNTS.md) · [Hidden UI and code](HIDDEN-UI-AND-CODE.md)']
(base/'EXECUTION.md').write_text('\n'.join(report)+'\n',encoding='utf8')
