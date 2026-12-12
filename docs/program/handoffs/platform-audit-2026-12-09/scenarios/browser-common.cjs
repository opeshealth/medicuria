const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || path.join(os.tmpdir(), 'medicuria-scenario-driver/node_modules/playwright-core'));
const folder = __dirname;
const base = 'https://medicuria.hospital:13443';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const coverage = read(path.join(folder, '../../platform-audit-plan-2026-12-09/coverage.json'));
const spec = read(path.resolve(folder,'../../../../..',coverage.sources.supplementalDesign));
const screens = new Map(coverage.screens.map(s => [s.id, s]));
const screenAt = new Map(coverage.screens.map(s => [new URL(s.navigationHrefToVerify, base).pathname, s.id]));
function write(name, data) { fs.writeFileSync(path.join(folder, name), JSON.stringify(data, null, 2) + '\n'); }
function now() { return new Date().toISOString(); }
async function login(page, card) {
  const target=new URL(card.home,base).pathname;
  await page.goto(base+'/login',{waitUntil:'domcontentloaded',timeout:35000});
  const input=page.locator('input[type=search]').first(),button=page.locator('[data-demo-role="'+card.id+'"]');
  await input.waitFor({timeout:20000});
  await input.fill(card.id);
  if(!await button.waitFor({state:'visible',timeout:2200}).then(()=>true).catch(()=>false)){
    await page.waitForLoadState('networkidle',{timeout:1500}).catch(()=>{});
    await input.fill('');await input.pressSequentially(card.id,{delay:15});
  }
  const arrival=page.waitForURL(u=>u.origin===base&&u.pathname===target,{waitUntil:'commit',timeout:43000});arrival.catch(()=>{});
  await button.click({timeout:17000,noWaitAfter:true});await arrival;
  await page.waitForLoadState('domcontentloaded',{timeout:15000}).catch(()=>{});
}
function errorName(e) {
  return e.message?.match(/net::[A-Z_]+/)?.[0] || (e.name==='TimeoutError'?'timeout':'runner-error');
}
const terms = new Set(('proxy api m18 m33 m34 m39 m40 operations clinical registry scheduling beds audit portal analytics privacy pharmacy hr dashboard statistics stock inventory '+
  'reports settings approvals review requests grants patients search lookup queue worklist worklists task tasks summary overview configuration roles facilities '+
  'identity identity-choices result results documents staff signin display sign-in my-work assigned workload feed list facility facility-profile assignments '+
  'encounters patient appointment appointments register consent nursing observations clinical-content referrals audit-events maintenance procurement billing '+ 
  'server-health backup backups restore scopes session permissions me health status queue-status triage occupancy active schedules slots templates current '+
  'resources roster handovers messages indicators emergency-access dispensations medications orders service-content directory access emergency reviews '+
  'prescriptions laboratory imaging devices nutrition transport bloodbank mortuary specialty integration reconciliation charges finance payroll claims tokens').split(/\s+/));
function serviceEvent(response) {
  const url=new URL(response.url());
  if(url.origin!==base || !url.pathname.startsWith('/api/') || url.pathname.includes('/auth/')) return null;
  const parts=url.pathname.split('/').filter(Boolean).map(x=>terms.has(x)||/^m[0-9]{2}$/.test(x)?x:'*');
  return {service:parts.slice(0,2).join('/'),operation:parts.join('/'), method:response.request().method(),status:response.status()};
}
function counts(events) {
  const tally={};
  for(const e of events) {
    const key=[e.method,e.operation,e.status].join(' '); tally[key]=(tally[key]||0)+1;
  }
  return tally;
}
module.exports={fs,path,chromium,folder,base,read,coverage,spec,screens,screenAt,write,now,login,errorName,serviceEvent,counts};
