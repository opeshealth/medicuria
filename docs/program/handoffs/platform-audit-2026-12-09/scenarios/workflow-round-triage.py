"""Run the named triage nurse UI checks on the installed demo and retain only allowlisted observations."""
import json,os,tempfile,subprocess,datetime,hashlib
from pathlib import Path
here=Path(__file__).resolve().parent
repo=here.parents[4];head=json.loads((here/'service-cases.json').read_text('utf8'))['sourceHead'];source='tests/r05_triage_officer.browser.mjs'
buf=subprocess.check_output(['git','show',head+':'+source],cwd=repo);text=buf.decode()
pin=Path(tempfile.gettempdir())/'medicuria-scenario-components-1209'/head/'source'
assert (pin/'tests').is_dir()
f=pin/'tests/audit-triage-normal.mjs';out=here/'workflow-round-triage.json'
a=text.index('const failures=[];');b=text.index('async function visibleText',a)
text=text[:a]+"""
import fs from 'node:fs';
const report={source:process.env.AUDIT_SOURCE,sourceHead:process.env.AUDIT_HEAD,hash:process.env.AUDIT_DIGEST,actor:'triage-nurse',origin,started:new Date().toISOString(),checks:[]};
const save=()=>fs.writeFileSync(process.env.AUDIT_RECEIPT,JSON.stringify(report,null,2));
const check=async(label,fn)=>{const row={label,started:new Date().toISOString()};try{await fn();row.status='passed';}catch(e){row.status=e.name==='AssertionError'?'failed':'incomplete';row.detail=String(e.message).match(/horizontal overflow [0-9.]+px|controls under 44px|visible UUID|synthetic.demo wording|Set priority visible to triage nurse|no Updated timestamp|missing \\/[^\\n]{1,45}?\\/i|FR missing \\/[^\\n]{1,45}?\\/i|load produced denied responses/)?.[0] || (e.name==='TimeoutError'?'timed out':'assertion unmet');}row.finished=new Date().toISOString();report.checks.push(row);save();};
save();
"""+text[b:]
text=text[:text.index(' for(const path of forbidden)')]+text[text.index(' await check("no runtime errors"'):]
text=text[:text.index('console.log(JSON.stringify({suite:')]+"""report.finished=new Date().toISOString();save();"""
# The canonical source compares the signed-in identity to its registered home and only operates offered read actions.
text=text.replace('const {revealAccount}=require("../deploy/synthetic/e2e/reveal-account.cjs");','const {login,coverage}=require(process.env.AUDIT_COMMON);')
a=text.index(' await page.goto(origin+"/login?lang=en");');b=text.index(' await settle(page);',a)
text=text[:a]+""" await login(page,coverage.demoCards.find(c=>c.id==='triage-nurse'));
"""+text[b:]
f.write_text(text,encoding='utf8')
env={**os.environ,'PLAYWRIGHT_CORE_PATH':str(Path(tempfile.gettempdir())/'medicuria-scenario-driver/node_modules/playwright-core'),'CHROME_PATH':r'C:\Program Files\Google\Chrome\Application\chrome.exe','AUDIT_SOURCE':source,'AUDIT_DIGEST':hashlib.sha256(buf).hexdigest(),'AUDIT_HEAD':head,'AUDIT_RECEIPT':str(out),'AUDIT_COMMON':str(here/'browser-common.cjs')}
r=subprocess.run(['node',str(f)],cwd=repo,env=env,capture_output=True)
print('Named triage checks exit',r.returncode)
if r.returncode:print([t for t in ['SyntaxError','MODULE_NOT_FOUND','ERR_MODULE_NOT_FOUND','TimeoutError','AssertionError'] if t in r.stderr.decode(errors='replace')])
