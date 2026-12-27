/**
 * Staff addresses are plain words: all different, old coded bookmarks redirect once, and other parts of the address are kept.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {stripTypeScriptTypes} from "node:module";
import {screens,roleHomes,screenPath,screenLabel,moduleLabel,homePath,homeArea,canonicalRedirect,screenIdForHref,billingTabPath,billingTabForHref,patientTabForHref,specificationLabel} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import {DEMO_ROLES} from "../apps/web/lib/demo-login.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const screenRegister=JSON.parse(read("registers/canonical-screens.json")).screen_register;
const moduleRegister=JSON.parse(read("registers/canonical-modules.json")).module_register;
const code=/\b(?:M\d{2}(?:-P\d{2})?(?:-S\d{2})?|G-S\d{2}|S\d{2})\b/i;
test("all 273 registered English slugs are unique and carry bilingual labels; 40 modules remain",()=>{
 assert.equal(screenRegister.length,273);assert.equal(moduleRegister.length,40);
 assert.equal(new Set(screenRegister.map(s=>s.slug)).size,273);
 assert.equal(new Set(screens.map(s=>s.route)).size,screens.length);assert.equal(screens.length,273);for(const s of screens)assert.match(s.route,new RegExp("^/(workforce|portal)/[a-z0-9-]+/[a-z0-9-]+$"));
 for(const s of screenRegister){
  const path=screenPath(s.id);
  assert.match(path,/^\/(workforce|portal)\/[a-z0-9-]+\/[a-z0-9-]+$/);
  assert.equal(path,(s.slug.startsWith("patient/")?"/portal/":"/workforce/")+s.slug);
  for(const lang of ["en","fr"]){assert.ok(screenLabel(s.id,lang));assert.doesNotMatch(screenLabel(s.id,lang),code);}
 }
 assert.equal(screens.filter(s=>s.route.startsWith("/portal/")).length,8);
});
test("every coded workstation bookmark redirects exactly once, without changing identity or unrelated query",()=>{
 for(const s of screens){
  const old="/workforce/clinical/"+s.id;
  assert.equal(canonicalRedirect(old,"lang=fr&screen="+s.id),s.route+"?lang=fr");
  assert.equal(canonicalRedirect(s.route,"lang=fr"),null);
  assert.equal(screenIdForHref(s.route+"?lang=fr#app-content"),s.id);
  assert.equal(screenIdForHref(old),s.id);
  assert.equal(canonicalRedirect(s.route,"area=M40&screen=M01-S01"),s.route);
  if(s.legacyRoute){const u=new URL(s.legacyRoute,"https://medicuria.invalid");assert.equal(canonicalRedirect(u.pathname,u.search),s.route);}
 }
 assert.equal(canonicalRedirect("/workforce/clinical/M99-S99",""),null);
 assert.equal(canonicalRedirect("/api/clinical/M01-S01",""),null);
 assert.equal(screenIdForHref("https://external.invalid"+screens[0].route),null);
});
test("role home mapping preserves every demo persona and removes coded query selectors",()=>{
 assert.equal(Object.keys(roleHomes).length,42);
 assert.equal(new Set(Object.values(roleHomes)).size,42);
 for(const [area,path] of Object.entries(roleHomes)){
  assert.equal(homePath(area),path);assert.equal(homeArea(path),area);
  assert.equal(canonicalRedirect("/workforce","area="+area+"&lang=fr"),path+"?lang=fr");
  assert.equal(canonicalRedirect(path,"area=M01"),path);
 }
 for(const r of DEMO_ROLES){assert.doesNotMatch(r.home,code);assert.ok(r.portal?r.home.startsWith("/portal/"):homeArea(r.home)||r.id==="midwife"&&r.home==="/workforce/wards/maternity?view=labour",r.id);}
 assert.equal(canonicalRedirect("/workforce","area=//external.invalid"),"/workforce");
 assert.equal(canonicalRedirect("/workforce","area=M01&area=M05"),"/workforce");
 assert.equal(homePath("constructor"),"/workforce");
});
test("billing and patient tasks retain stable identity on history and old bookmarks",()=>{
 for(let n=1;n<=7;n++){const tab="S0"+n;assert.equal(billingTabForHref(billingTabPath(tab)),tab);assert.equal(billingTabForHref("/workforce/revenue/billing#"+tab),tab);}
 assert.equal(billingTabForHref("/workforce/doctor"),null);
 assert.equal(billingTabForHref("/workforce/billing/settings"),"setup");
 assert.equal(canonicalRedirect("/workforce/revenue/billing","screen=M19-setup"),"/workforce/billing/prices-and-billing-setup");
 for(const s of screens.filter(s=>s.route.startsWith("/portal/patient/")))assert.equal(patientTabForHref(s.route),s.id.slice(4));
 assert.equal(patientTabForHref(screenPath("M18-S07")),null);
});
test("real Next configuration rewrites every named address to its retained renderer; no alias loops",async()=>{
 const body=stripTypeScriptTypes(read("apps/web/next.config.ts")).replace(/^import .*$/gm,"").replace("export default nextConfig","return nextConfig");
 const config=new Function("readFileSync","join","__dirname",body)(readFileSync,join,resolve("apps/web"));
 const rewrites=(await config.rewrites()).beforeFiles;
 for(const s of screens){const destination=s.route.startsWith("/portal/")?"/portal/patient?screen="+s.id:"/workforce/clinical/"+s.id;assert.deepEqual(rewrites.filter(x=>x.source===s.route),[{source:s.route,destination}]);}
 for(const [area,path] of Object.entries(roleHomes))assert.deepEqual(rewrites.filter(x=>x.source===path),[{source:path,destination:"/workforce?area="+area}]);
 // A redirect lands on a screen, or on a health-programme area page that exists in the app (an abbreviated programme address redirects to its words).
 const programmePage=d=>{const m=/^\/workforce\/programmes\/([a-z0-9-]+)(\/:page)?$/.exec(d);return Boolean(m)&&existsSync(resolve("apps/web/app/workforce/programmes",m[1],m[2]?"[page]/page.tsx":"page.tsx"));};
 assert.equal(config.redirects,undefined,"old addresses are redirected by the proxy alone");const redirects=[];for(const rule of redirects){assert.ok(screens.some(s=>s.route===rule.destination)||programmePage(rule.destination),rule.destination);assert.ok(!redirects.some(x=>x.source===rule.destination));}
});
test("static specification labels become names without touching clinical values",()=>{
 assert.equal(specificationLabel("M05-S01","fr"),screenLabel("M05-S01","fr"));
 assert.equal(specificationLabel("M04","en"),moduleLabel("M04","en"));
 assert.doesNotMatch(specificationLabel("M04-S01/S02 and M20-S01–S06","en"),code);
 for(const lang of ["en","fr"]){const label=specificationLabel("G-S01/S02, M05-S01/S02/S03 and S04",lang,"M05");assert.doesNotMatch(label,code);for(const id of ["G-S01","G-S02","M05-S01","M05-S02","M05-S03","M05-S04"])assert.ok(label.includes(screenLabel(id,lang)),id); }
});

test("all existing coded alias families preserve query context and refuse foreign IDs",()=>{
 const aliases={M02:"scheduling",M16:"referrals",M32:"privacy",M34:"audit",M35:"integrations"};
 for(const screen of screens){
  const module=screen.id.split("-")[0],family=aliases[module];
  if(family)assert.equal(canonicalRedirect("/workforce/"+family+"/"+screen.id,"lang=fr&view=read"),screen.route+"?lang=fr&view=read");
  if(["M21","M22","M23","M25","M27","M29","M31","M37"].includes(module))assert.equal(canonicalRedirect("/workforce/operations/"+module+"/"+screen.id,"lang=en"),screen.route+"?lang=en");
 }
 for(const module of ["M21","M22","M23","M25","M29","M31","M37"])assert.equal(canonicalRedirect("/workforce/operations/"+module,"lang=en"),screenPath(module+"-S01")+"?lang=en");
 for(const path of ["/workforce/scheduling/M16-S01","/workforce/operations/M21/M22-S01","/workforce/operations/M27","/workforce/operations/M99/M99-S01"])assert.equal(canonicalRedirect(path,""),null,path);
 assert.equal(screenIdForHref("/workforce/revenue/billing?screen=M19-S01&screen=M19-S02"),null);
});
test("every governed setting retains its canonical or supplemental page without a code label",async()=>{
 const {programmePageReference,programmeDisplayText}=await import("../apps/web/lib/programmes/pages.ts");
 const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
 // Main added hospital city and custom seal settings; the statistician added 15 report settings; a211e72fa moved six billing values
 // out of the code into settings (statistics payer categories and ageing days, cash denominations, currency names, charge overlap, name refresh).
 // A floor, not an exact count: settings are still being added as hard-coded values move to the admin panel. Losing one fails;
 // every setting, old or new, must still pass the page and label checks below.
 assert.ok(settings.length>=205,"settings were removed: "+settings.length);
 for(const setting of settings){
  const canonical=screens.find(s=>s.id===setting.screenId);
  for(const lang of ["en","fr"]){
   const destination=canonical?{href:canonical.route,label:canonical[lang]}:programmePageReference(setting.screenId,lang);
   assert.ok(destination,setting.key+" owner");
   assert.match(destination.href,/^\/(?:workforce|portal)\//); // a setting may belong to a patient portal page
   assert.doesNotMatch(destination.label,code);
  }
 }
 for(const lang of ["en","fr"])assert.doesNotMatch(programmeDisplayText("M19 / M20 / X-F-P06",lang),/\b(?:M\d{2}|X-F-P\d{2})\b/);
});

test("a link to one part of the control panel keeps the part it names",()=>{
 const page="/workforce/facility/facility-hierarchy";
 assert.equal(canonicalRedirect(page,"?view=settings&section=profile&area=areaPoints"),null);
 assert.equal(canonicalRedirect(page,"?view=settings&section=clinical&area=M15&screen=M29-S01"),page+"?view=settings&section=clinical&area=M15");
 // Elsewhere "area" is still an old selector and leaves the address.
 assert.equal(canonicalRedirect(page,"?area=M15"),page);
});
