"""Run the repository's clinical workflow assertions against this audit's private fixture."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

here=Path(__file__).resolve().parent
root=here.parents[4]
meta=json.loads((here/'private-stack.json').read_text())
project='medicuria-scenario-audit-1209'
assert meta['project']==project and meta['origin']=='https://web-synthetic.test:20443'
assert meta['steps'][-1]['step'].startswith('seed scoped') and meta['steps'][-1].get('exit')==0 and not meta.get('cleanup')
head=meta['configurationHead']
original='tests/e2e_synthetic_browser.cjs'
def source(name):return subprocess.check_output(['git','show',head+':'+name],cwd=root)
raw=source(original)
tmp=Path(tempfile.gettempdir())/'medicuria-scenario-audit-src-1209'
fixture=tmp/'source'
assert (fixture/'deploy/synthetic/compose.e2e.yaml').is_file()
driver=tmp/'run-private-owners.cjs'
helper=tmp/'reveal-account.cjs'
helper.write_bytes(source('deploy/synthetic/e2e/reveal-account.cjs'))
code=raw.decode().split('const flows =')[0]
code=code.replace('../deploy/synthetic/e2e/reveal-account.cjs','./reveal-account.cjs').replace('["compose", "-f"', '["compose", "--project-name", "'+project+'", "-f"')
assert code.count('--project-name')==1
# Preserve each owner assertion. Persist only allowlisted task labels and dispositions.
start=code.index('function record(lang,'); stop=code.index('async function signIn',start)
code=code[:start]+'''
function record(lang,id,status,detail){
  const text=String(detail||'');
  const http=text.match(/(?:answered|create|HTTP) (\\d{3})/i);
  const reason=!detail?'':/timeout|timed out|waiting for/i.test(text)?'control or response timed out':
    /no verified active encounter|no approved, bed-proposed|no patient from/i.test(text)?'dependent record unavailable':
    http?'owner answered HTTP '+http[1]:/database|count=/i.test(text)?'database assertion or fixture dependency':'workflow assertion';
  results.push({lang,id,status,reason,time:new Date().toISOString()});
  fs.writeFileSync(process.env.OWNER_OUTPUT,JSON.stringify({results},null,2));
}
async function step(lang,id,fn){
  try{await fn();record(lang,id,'PASS','');}
  catch(e){record(lang,id,e instanceof Blocked?'BLOCKED':'ASSERTION_UNMET',e.message);}
}
'''+code[stop:]
code+='''
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:20443, MAP oidc-synthetic.test 127.0.0.1:20444']});
 try{
  for(const lang of ['en','fr']){
   const ctx=await browser.newContext({ignoreHTTPSErrors:true,locale:lang==='fr'?'fr-FR':'en-CA'});
   await ctx.route('**/*',r=>{
     const u=new URL(r.request().url());return ['https://web-synthetic.test:20443','https://oidc-synthetic.test'].includes(u.origin)?r.continue():r.abort();
   });
   ctx.setDefaultTimeout(9500);ctx.setDefaultNavigationTimeout(22000);
   for(const [id,fn] of [['M04-denied',M04denied],['M03',M03],['M04',M04],['M05',M05],['M06',M06],['M21',M21]]){
     const p=await ctx.newPage();await step(lang,id,()=>fn(p,lang));await p.close().catch(()=>{});
   }
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(()=>process.exitCode=2);
'''
driver.write_text(code,encoding='utf8')
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
save=here/'private-owner-flows.json'
tempout=tmp/'private-case-status.json'
tempout.write_text('{"results":[]}',encoding='utf8')
env={**os.environ,'MEDICURIA_SYNTHETIC_WEB_PORT':'20443','MEDICURIA_SYNTHETIC_OIDC_PORT':'20444','OWNER_OUTPUT':str(tempout),'PLAYWRIGHT_CORE_PATH':str(Path(tempfile.gettempdir())/'medicuria-scenario-driver/node_modules/playwright-core')}
receipt={'head':head,'source':original,'sourceSHA256':hashlib.sha256(raw).hexdigest(),'origin':meta['origin'],'started':now(),'results':[]}
save.write_text(json.dumps(receipt,indent=2),encoding='utf8')
run=subprocess.run(['node',str(driver)],cwd=fixture,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
receipt.update(json.loads(tempout.read_text()),exit=run.returncode,finished=now())
save.write_text(json.dumps(receipt,indent=2)+'\n',encoding='utf8')
