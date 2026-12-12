"""Review name-reference candidates against framework annotations, configuration and tests."""
from collections import Counter, defaultdict
from pathlib import Path
import json
import re
import subprocess
from urllib.parse import quote

root=Path.cwd()
out=Path(__file__).resolve().parents[1]
graph=json.loads((out/'evidence/reachability.json').read_text())
files=graph['javaNoOtherSourceNameCandidates']
names={Path(f).stem for f in files}
matcher=re.compile(r'\b(?:'+'|'.join(sorted(map(re.escape,names),key=len,reverse=True))+r')\b')
reference=defaultdict(lambda:defaultdict(list))
tree=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z']).decode('utf8').split('\0')
for fn in filter(None,tree):
    f=Path(fn)
    if not f.is_file() or not fn.startswith(('services/','deploy/','tools/','tests/','apps/','packages/','.github/')):continue
    if f.name not in ['Dockerfile','pom.xml'] and f.suffix.lower() not in {'.properties','.sh','.java','.yaml','.yml','.xml','.json','.gradle','.toml','.kt','.kts','.py','.ts','.mjs','.txt'} and 'META-INF/services/' not in fn:continue
    if f.stat().st_size>2*1024*1024:continue
    if '/src/main/java/' in fn:continue
    category='test' if re.search(r'(^tests/|/tests?/|/src/it/|/src/test/|/test_|\.test\.)',fn) else 'configuration or other source'
    contents=f.read_text(encoding='utf8',errors='ignore')
    for n in set(matcher.findall(contents)):reference[n][category].append(fn)

markers=re.compile(r'@(SpringBootApplication|RestControllerAdvice|ControllerAdvice|RestController|ConfigurationProperties|Configuration|Component|Service|Repository|Controller|Entity|Aspect|WebFilter|Scheduled|Bean)\b')
rows=[]
for fn in files:
    source=(root/fn).read_text(encoding='utf8',errors='ignore')
    n=Path(fn).stem
    annotations=sorted(set(markers.findall(source)))
    refs=reference[n]
    if annotations:disposition='Framework discovery or registration candidate'
    elif refs.get('configuration or other source'):disposition='Referenced outside Java main sources'
    elif refs.get('test'):disposition='Test references only in this scan'
    else:disposition='No external name reference found in this scan'
    rows.append({'path':fn,'className':n,'classification':disposition,'annotationsInFile':annotations,'references':dict(refs)})
(out/'evidence/code-dispositions.json').write_text(json.dumps(rows,indent=2)+'\n')
lines=['# Hidden UI and unused-code review','',
       'The compiler/import graph identified 11 JavaScript or TypeScript candidates, and a Java class-name screen identified 155 more. This appendix records evidence for each candidate. Removing production, migration, plugin or recovery code requires a verified replacement or proof that no supported configuration loads it.','',
       '## Browser and mobile UI','',
       'The installed role-home DOMs linked to 142 canonical screen IDs. The 130 remaining IDs appear individually in the module dossiers with zero card-home links. Many task screens can be reached from another screen or through patient context. Five route and component-dispatch source tests passed. The clearest confirmed missing UI is seven surveillance URLs returning HTTP 404. Four other screen/data availability issues from the first browser pass were rechecked individually. [Screen-level results](MODULES.md) · [Programme checks](evidence/programme-ui.json) · [Targeted repeats](evidence/targeted-ui.json) · [Navigation tests](evidence/supporting-tests.json)','',
       '## JavaScript and TypeScript','',
       '| Candidate path | Evidence and disposition |','| --- | --- |']
notes={'apps/deployment-manager/typescript-loader.cjs':'The build script names the loader in its webpack rule. Keep it as a build entry.',
       'apps/patient-mobile/plugins/withSecureWindow.js':'The plugin exists and its code tests pass. Four examined static/dynamic app configurations omit registration. Fix or otherwise prove the native window control.',
       'apps/patient-mobile/queueStatus.ts':'No reachable source imports this module in the scanned app. A similarly named state variable is insufficient to establish runtime use.',
       'apps/web/components/beds/AdmissionStatus.tsx':'No production entry path found. Review the bed workspace and any external integration before retirement.',
       'apps/web/lib/beds/admission-status.mjs':'The candidate bed component references this helper. Neither is reachable from a recognized entry in this graph.',
       'apps/web/lib/expired-staff-session-janitor.mjs':'Tests exercise this helper. A deployed schedule was not verified. Confirm operational ownership of expired-session cleanup.',
       'apps/web/lib/mobile-more-controller.ts':'Test references exist. Verify the supported mobile navigation entry before removal.',
       'apps/web/lib/ui/sha256.ts':'The scan found no direct inbound application edge. Confirm packaged or external imports.',
       'packages/offline-device-sdk/browser-check/check.js':'Manual browser check asset. It is outside ordinary application navigation.',
       'packages/offline-device-sdk/browser-check/serve.mjs':'Local server for the SDK browser check. It is a development entry.',
       'packages/ux-core/vitest.config.ts':'Test framework configuration loaded by convention.'}
for r in graph['unresolved']:
    fn=r['file'];lines.append(f"| [{fn}](../../../../{quote(fn)}) | {notes[fn]} |")
lines+=['','[Import graph and dynamic importer inventory](evidence/reachability.json) · [Patient build configuration](evidence/mobile-config.json)','',
        '## Java','',
        'Each row starts from a class with no other main-source file naming it in the initial screen. The second pass searched first-party test and configuration/source files up to 2 MiB, and looked for framework annotations inside the candidate. A name or annotation is a review clue. It does not demonstrate that the class loads or that its protected behavior is exercised. Same-named classes can share hits.','']
for k,v in Counter(r['classification'] for r in rows).items():lines.append(f'- {k} — {v}.')
lines+=['','| Candidate source | Classification | Example evidence |','| --- | --- | --- |']
for r in rows:
    fn=r['path'];refs=r['references'];example=next(iter(refs.get('configuration or other source',[]) or refs.get('test',[])),None)
    clues=' '.join('@'+k for k in r['annotationsInFile'])
    if example:clues+=' '+f'[{example}](../../../../{quote(example)})'
    lines.append(f"| [{fn}](../../../../{quote(fn)}) | {r['classification']} | {clues.strip() or 'No independent reference found'} |")
lines+=['','[Full matched path inventory](evidence/code-dispositions.json)']
(out/'HIDDEN-UI-AND-CODE.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
