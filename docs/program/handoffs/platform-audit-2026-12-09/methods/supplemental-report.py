"""Trace supplementary programme pages, management views, auxiliary surfaces and governed setting keys."""
import json
import re
import subprocess
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote

base=Path(__file__).resolve().parents[1]
e=base/'evidence'
def load(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))
c=load(base.parent/'platform-audit-plan-2026-12-09/coverage.json')
programme={r['id']:r for r in load(e/'programme-ui.json')['pages']}
reg=load(Path('registers/health-programmes.json'))['pages']
design_ids={r['id'] for r in c['supplementalSurfaces']['programme_pages']}
lines=['# Programme pages, management views and settings','',
       '## Public health and financing programmes','',
       'The programme register lists 58 pages. The supplemental design inventory lists 51. The installed browser audit visited each register URL through a normal synthetic programme session. A 200 response measures opening the route. It does not prove the case could be submitted to an external programme or that an authorized reviewer received it. [Runtime receipt](evidence/programme-ui.json) · [Programme source](../../../../registers/health-programmes.json)','',
       '| Programme page | Mode in register | Intended treatment | In 51-page design inventory | HTTP |','| --- | --- | --- | --- | ---: |']
for r in reg:
    lines.append(f"| {r['id']} {r['name']} | {r['mode']} | {r['disposition']} | {'yes' if r['id'] in design_ids else 'no'} | {programme.get(r['id'],{}).get('status','no receipt')} |")
model=Path('apps/deployment-manager/src/model.ts').read_text(encoding='utf8')
values={v:set(re.findall(r'"([^"]+)"',re.search('export const '+v+r'\s*=\s*\[([^\]]+)\]',model).group(1))) for v in ['wizardSteps','navigation']}
lines+=['','## Deployment manager','',
        'The independent management UI has a 20-step installation wizard and a separate navigation model. Exact string matches below refer to those model declarations. The service tests and isolated browser exercise are recorded in the execution appendix. [Model declarations](../../../../apps/deployment-manager/src/model.ts) · [Execution results](EXECUTION.md)','',
        '| Design view | Model entry confirmed |','| --- | --- |']
for r in c['supplementalSurfaces']['deployment_manager_views']:
    _,kind,key=r['id'].split('-',2);hit=key in values['wizardSteps' if kind=='W' else 'navigation']
    lines.append(f"| {r['label']} | {'yes' if hit else 'exact key absent, review naming or composition'} |")
lines+=['','## Auxiliary surfaces','','| Design surface | Scope examined |','| --- | --- |']
notes=['Public login, shared redirects and published role cards.',
       'M01, M04 and patient/encounter disclosure checks. Patient identity was never recorded in these receipts.',
       'M24 and the staff-self-service menu. No proof of physical visitor gate processing.',
       'M24 badge and print registry checks. Physical scanners and badge printers remain unverified.',
       'Mobile shell, session and privacy checks. A deployed staff handset was unavailable.',
       'Patient build configuration, OIDC and privacy regressions. The secure-window plugin lacked registration.',
       'M29, facility member boundaries and the governed settings mapping below.',
       'M04 bed and admission service tests and registered screens.',
       'M19 and M20 roles, service cases and the independent refund workflow.',
       'Clinical service settings, M30 content checks and the 182-key mapping below.',
       'M28 role-specific browser routes, including the hydrated reporting screen.',
       'M39/M40 metadata, service suites, backups and restore procedures.',
       'Printed preview registries, source tests and installed template results.',
       'Canonical routes, dispatch, home-link coverage and 64 design workflow references.',
       '58 registered programme routes and the programme service suite.',
       'Separate management server, UI build, navigation model and isolated tests.',
       'M32, M35 and M36 service and route receipts. External service or hardware validation remains open.',
       'M05 and M31 service test cases. Institutional signing providers and paper acceptance remain open.',
       '186 role-card home paths, shared login and lock behavior, and canonical screen navigation.']
for r,n in zip(c['supplementalSurfaces']['auxiliary_surfaces'],notes,strict=True):
    lines.append(f"| {r['id']} {r['label']} | {n} |")
settings=c['governedSettings']
matcher=re.compile('|'.join(sorted((re.escape(r['key']) for r in settings),key=len,reverse=True)))
refs=defaultdict(set)
names=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z']).decode('utf8').split('\0')
for n in names:
    p=Path(n)
    if not n.startswith(('apps/','services/','packages/','deploy/')) or p.suffix.lower() not in {'.java','.sql','.json','.ts','.tsx','.mjs','.yaml','.yml'}:continue
    if re.search(r'/tests?/|/src/it/|\.test\.|/evidence/',n) or not p.is_file() or p.stat().st_size>1800000:continue
    for key in set(matcher.findall(p.read_text(encoding='utf8',errors='ignore'))):refs[key].add(n)
screens={r['id']:r for r in load(e/'demo-screens.json')['rows']}
rows=[{**r,'literalReferences':sorted(refs[r['key']]),'destinationObservation':screens.get(r['destination'],{}).get('result','no canonical page observation')} for r in settings]
(e/'settings-source-map.json').write_text(json.dumps(rows,indent=2)+'\n',encoding='utf8')
lines+=['','## Governed settings','',
        f"Of {len(rows)} declared settings, {sum(bool(r['literalReferences']) for r in rows)} keys appeared literally in the scanned application, deployment or service files. Generated catalogues and dynamic translation can affect these counts. A destination opened in the browser is evidence for the page only. A settings change still requires an authorized proposal, independent review where required, a durable effect at its owner and audit evidence. The audit made no setting changes on the shared demo. [Source references by key](evidence/settings-source-map.json)",'',
        '| Owner | Setting | Destination | First literal source match |','| --- | --- | --- | --- |']
for r in rows:
    ref=r['literalReferences'][0] if r['literalReferences'] else None
    source=f'[{ref}](../../../../{quote(ref)})' if ref else 'No literal match'
    lines.append(f"| {r['owner']} | {r['key']} | {r['destination']} | {source} |")
(base/'SUPPLEMENTAL.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
