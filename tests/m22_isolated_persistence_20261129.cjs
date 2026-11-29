const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require(process.env.PLAYWRIGHT_CORE_PATH);
const folder = path.resolve(process.env.SYNQORIA_ISOLATED_FORM_DIR || '');
assert.match(path.basename(folder), /^synqoria-additional-form-[a-f0-9]{10}$/);
assert.equal(process.env.SYNQORIA_ISOLATED_FORM_GO, 'OWN-DISPOSABLE-M22-ONLY');
assert.equal(require(path.join(process.env.PLAYWRIGHT_CORE_PATH, 'package.json')).version, '1.56.1');
const config = JSON.parse(fs.readFileSync(path.join(folder,'compose.json')));
assert.equal(config.name, path.basename(folder));
const origin = 'https://web-synthetic.test:21443';
const journalPath = path.join(folder,'chrome-host-journal.json');
const journal = {project:config.name, stage:'prepared', requests:[], checks:[], mutationOutcome:'NOT_STARTED'};
function record(stage) { journal.stage=stage; fs.writeFileSync(journalPath,JSON.stringify(journal,null,2)); console.log(stage); }
(async()=>{
 let context;
 try {
  record('launching fresh host Chrome, strict certificate verification');
  context = await chromium.launchPersistentContext(path.join(folder,'chrome-profile-m22'), {
   headless:true, timeout:30000, ignoreHTTPSErrors:false, executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
   args:['--host-resolver-rules=MAP web-synthetic.test:21443 127.0.0.1:21443, MAP oidc-synthetic.test:443 127.0.0.1:21444'],
  });
  journal.browserVersion = context.browser()?.version() || 'unknown';
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  page.on('request',request=>{
   const pathname = new URL(request.url()).pathname;
   if(request.method()==='POST' && pathname==='/api/operations/proxy/M22/items') {
    journal.requests.push({method:'POST',pathname,payload:request.postDataJSON()});
    journal.mutationOutcome='REQUEST_STARTED_AWAITING_RECEIPT'; record('visible M22 create request issued');
   }
  });
  await page.goto(origin+'/login'); journal.checks.push('strict HTTPS login rendered'); record('login rendered');
  await page.goto(origin+'/api/operations/auth/start');
  const account = page.locator('button[data-persona="storesclerk"]');
  await account.waitFor({state:'attached'});
  if(!await account.isVisible()) await page.locator('details summary').click();
  await account.click(); await page.waitForURL(url=>url.pathname.startsWith('/workforce'));
  journal.checks.push('normal storesclerk authorization-code callback'); record('normal sign-in complete');
  await page.goto(origin+'/workforce/clinical/M22-S01?lang=en');
  const form = page.locator('form:has(input[name="title"])'); await form.waitFor();
  const title = 'SYNTHETIC-ISOLATED-STATIONERY-'+crypto.randomUUID();
  await form.locator('input[name="title"]').fill(title);
  await form.locator('select[name="stockClass"]').selectOption('STATIONERY');
  const pending = page.waitForResponse(response=>new URL(response.url()).pathname==='/api/operations/proxy/M22/items' && response.request().method()==='POST');
  record('about to submit visible quarantined stock form once');
  await form.locator('button[type="submit"]').click();
  const response=await pending; journal.receiptStatus=response.status(); record('server response received');
  assert.ok([200,201].includes(response.status()),'save status '+response.status());
  const item=await response.json(); journal.receipt=item; journal.mutationOutcome='ACCEPTED_RECEIPT_CAPTURED'; record('receipt recorded');
  assert.equal(item.status,'QUARANTINED'); assert.equal(item.version,1); assert.equal(item.fields.stockClass,'STATIONERY');
  journal.checks.push('visible form accepted as QUARANTINED version1');
  await page.goto(origin+'/workforce/clinical/M22-S04?lang=en');
  await page.goto(origin+'/workforce/clinical/M22-S01?lang=en');
  await page.getByRole('button').filter({hasText:title}).first().click();
  await page.getByRole('heading',{name:title,exact:true}).waitFor();
  journal.checks.push('leave and return readback'); record('leave-return readback passed');
  await page.reload();
  await page.getByRole('button').filter({hasText:title}).first().click();
  await page.getByRole('heading',{name:title,exact:true}).waitFor();
  journal.checks.push('full reload readback'); record('full reload passed');
  journal.result='PASS_VISIBLE_SAVE_NAVIGATION_RELOAD';
 } catch(error) { journal.result='FAILED'; journal.error=error.message.slice(0,800); process.exitCode=1; }
 finally {
  record('closing browser; never automatically retry a mutation');
  if(context) await context.close();
  record('finished');
 }
})().catch(error=>{journal.error=error.message.slice(0,800); record('fatal'); process.exitCode=1;});
