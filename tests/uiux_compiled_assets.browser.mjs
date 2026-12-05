import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core');
const origin=process.env.MEDICURIA_UI_BASE_URL||'http://127.0.0.1:3218';
const out=process.env.MEDICURIA_UI_ARTIFACT_DIR||'/tmp/medicuria-uiux-assets';await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});let assertions=0;const errors=[];
try{
 for(const route of ['/login','/documents','/hospital-documents','/ui/printables','/ui/catalog','/ui/catalog/components'])for(const width of [320,768,1440])for(const lang of ['en','fr']){
  const page=await browser.newPage({viewport:{width,height:1000}});page.on('pageerror',e=>errors.push(e.message));
  const fonts=[];page.on('response',r=>{if(r.url().includes('.woff2'))fonts.push([r.url(),r.status()])});
  const response=await page.goto(origin+route+'?lang='+lang);assert.equal(response.status(),200);assertions++;
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.evaluate(()=>[...document.fonts].some(f=>f.family==='Inter'&&f.status==='loaded')),true,route+' loads Inter');assertions++;
  assert.ok(fonts.length&&fonts.every(([url,status])=>new URL(url).origin===origin&&status===200),route+' offline font requests');assertions++;
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,route+' fits '+width);assertions++;
  if(route==='/ui/catalog/components'){
   await page.getByRole('button',{name:'12 dialog variants'}).click();
   for(let i=0;i<12;i++){
    const trigger=page.locator('.syn-gallery-button').nth(i);await trigger.click();const dialog=page.getByRole('dialog');await dialog.waitFor();
    assert.match(await dialog.getAttribute('aria-labelledby'),/syn-dialog-heading/);assert.ok((await dialog.getByRole('heading').innerText()).trim());assertions+=2;
    await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>Boolean(document.activeElement.closest('dialog'))),true);assertions++;
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.equal(await trigger.evaluate(e=>e===document.activeElement),true);assertions++;
   }
  }
  if(route==='/hospital-documents'&&lang==='fr'&&[320,1440].includes(width))await page.screenshot({path:out+'/documents-'+width+'.png',fullPage:true});
  await page.close();
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:'compiled application public UI and 12 dialog specimens',visits:36,assertions,authenticatedWorkflows:false}));
}finally{await browser.close()}
