/**
 * Opens every readable public address and every old coded one in a real browser: the page renders, the old address redirects once, and no
 * screen code is left in the address bar.
 * Needs a running web app (MEDICURIA_UI_BASE_URL) and Chrome.
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {publicPageRoutes,publicPagePrefixes,catalogPath} from '../apps/web/lib/app-shell/public-page-routes.mjs';
import {screens,roleHomes} from '../apps/web/lib/app-shell/workforce-routes.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core');
const origin=process.env.MEDICURIA_UI_BASE_URL||'http://127.0.0.1:3218';
const out=process.env.MEDICURIA_UI_AUDIT_DIR||'/tmp/medicuria-clean-public-routes';
await mkdir(out,{recursive:true});
const code=/\b(?:M\d{2}(?:-P\d{2})?(?:-S\d{2})?|G-S\d{2}|S\d{2})\b/i;
const prefixes=publicPagePrefixes;
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
const context=await browser.newContext();
const results={registeredPages:0,legacyRedirects:0,bareRedirects:0,catalogRenders:0,viewportChecks:0,historyChecks:0,requestGuards:0,failures:[],pageErrors:[]};
async function pool(items,count,run){let next=0;await Promise.all(Array.from({length:count},async()=>{while(next<items.length){const item=items[next++];await run(item);}}));}
function plainHref(href){const u=new URL(href,origin);if(u.origin!==origin||u.pathname.startsWith('/api/'))return;assert.doesNotMatch(decodeURIComponent(u.pathname+u.search+u.hash),code,href);}
try{
 const entries=Object.entries(publicPageRoutes).flatMap(([kind,group])=>Object.entries(group).map(([id,path])=>({kind,id,path})));
 await pool(entries,12,async({kind,id,path})=>{
  try{
   const old=await context.request.get(origin+prefixes[kind]+id+'?lang=fr&screen='+id,{maxRedirects:0});assert.equal(old.status(),307);assert.equal(new URL(old.headers().location,origin).pathname,path);assert.equal(new URL(old.headers().location,origin).search,'?lang=fr');results.legacyRedirects++;
   const response=await context.request.get(origin+path+'?lang=en',{maxRedirects:0});assert.equal(response.status(),200,path);const html=await response.text();assert.match(html,/<h1\b/);assert.doesNotMatch(html.match(/<title>(.*?)<\/title>/s)?.[1]??'',code);
   for(const match of html.matchAll(/<a\b[^>]*href="([^"]+)"/g))plainHref(match[1].replaceAll('&amp;','&'));
   results.registeredPages++;
  }catch(error){results.failures.push({kind,id,path,error:String(error)});}
 });
 const bare=[...Object.entries(roleHomes).filter(([id])=>/^M\d{2}$/.test(id)).map(([id,path])=>({id,path})),...screens.map(s=>({id:s.id,path:s.route}))];
 await pool(bare,12,async({id,path})=>{for(const prefix of ['/','/workforce/']){try{const r=await context.request.get(origin+prefix+id+'?lang=fr',{maxRedirects:0});assert.equal(r.status(),307);assert.equal(new URL(r.headers().location,origin).pathname,path);results.bareRedirects++;}catch(error){results.failures.push({id,prefix,error:String(error)});}}});
 for(const kind of Object.keys(publicPageRoutes)){
  const [id,path]=Object.entries(publicPageRoutes[kind])[0];
  const head=await context.request.head(origin+prefixes[kind]+id,{maxRedirects:0});assert.equal(head.status(),307);assert.equal(new URL(head.headers().location,origin).pathname,path);results.requestGuards++;
  const post=await context.request.post(origin+prefixes[kind]+id,{maxRedirects:0});assert.ok(![301,302,303,307,308].includes(post.status()));assert.equal(post.headers().location,undefined);results.requestGuards++;
 }
 for(const path of ['/M99','/M02-S99','/ui/catalog/M99-S01','/portal/documents/DOC-M18-99','/workforce/printables/P99']){
  const response=await context.request.get(origin+path,{maxRedirects:0});assert.equal(response.status(),404,path);results.requestGuards++;
 }
 const pages=await Promise.all(Array.from({length:4},()=>context.newPage()));let next=0;
 await Promise.all(pages.map(async page=>{page.on('pageerror',e=>results.pageErrors.push(e.message));while(next<screens.length){const screen=screens[next++];try{
  await page.goto(origin+catalogPath(screen.id),{waitUntil:'domcontentloaded'});await page.locator('.syn-ui-preview').waitFor();
  assert.equal(new URL(page.url()).pathname,catalogPath(screen.id));assert.doesNotMatch(await page.locator('body').innerText(),code,screen.id);results.catalogRenders++;
 }catch(error){results.failures.push({id:screen.id,error:String(error)});}}await page.close();}));
 const page=await context.newPage();
 for(const width of [320,768,1440])for(const path of ['/ui/catalog','/ui/catalog/workflows',catalogPath('M02-S01'),Object.values(publicPageRoutes.printables)[0],Object.values(publicPageRoutes.documents)[0]]){
  await page.setViewportSize({width,height:1000});await page.goto(origin+path,{waitUntil:'domcontentloaded'});await page.evaluate(()=>document.fonts.ready);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,path+' at '+width);results.viewportChecks++;
 }
 await page.goto(origin+'/ui/catalog');await page.locator('a[href="'+catalogPath('M02-S01')+'"]').click();await page.waitForURL(origin+catalogPath("M02-S01"));assert.equal(new URL(page.url()).pathname,catalogPath('M02-S01'));results.historyChecks++;
 await page.reload();assert.equal(new URL(page.url()).pathname,catalogPath('M02-S01'));results.historyChecks++;
 await page.goBack();await page.waitForURL(origin+'/ui/catalog');assert.equal(new URL(page.url()).pathname,'/ui/catalog');results.historyChecks++;
 await page.goForward();await page.waitForURL(origin+catalogPath("M02-S01"));assert.equal(new URL(page.url()).pathname,catalogPath('M02-S01'));results.historyChecks++;
 await page.screenshot({path:out+'/appointments-readable-route.png',fullPage:true});await page.close();
 assert.deepEqual(results.failures,[]);assert.deepEqual(results.pageErrors,[]);
 console.log(JSON.stringify(results));
}finally{await writeFile(out+'/audit.json',JSON.stringify(results,null,2)+'\n');await browser.close();}
