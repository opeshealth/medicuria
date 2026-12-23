import {screenPath,canonicalRedirect} from "../apps/web/lib/app-shell/workforce-routes.mjs";
// Audit 2026-12-02: 28 module screen aliases must lead to the one canonical workstation address.
// Runs the real next.config.ts and the real alias pages with only their Next.js navigation calls replaced. Not browser or clinical evidence.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {join,resolve} from "node:path";
import {stripTypeScriptTypes} from "node:module";
import {resolveScreenId} from "../apps/web/lib/app-shell/navigation-contract.mjs";
const read=p=>readFileSync(p,"utf8");
const catalog=JSON.parse(read("apps/web/lib/app-shell/catalog.json"));
const screens=catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens));
const families={M15:["blood-bank",6],M17:["specialties",4],M20:["insurance",6],M33:["access-admin",7],M36:["devices",5]};
const aliases=Object.entries(families).flatMap(([module,[directory,count]])=>Array.from({length:count},(_,i)=>{
 const id=module+"-S0"+(i+1);
 return {id,module,directory,legacy:"/workforce/"+directory+"/"+id,canonical:screenPath(id)};
}));
// A page may now render a drawn screen (JSX); that return is replaced by a marker, since only the redirect and not-found decisions are run here.
const code=path=>stripTypeScriptTypes(read(path).replace(/return <[A-Z]\w*[^;]*\/>;/g,'return "rendered in place";')).replace(/^import type .*$/gm,"");
// The real address table of the drawn screens (components/support-clinics/routes.ts), so the pages can ask inGroup_18 as they do in the build.
const {inGroup_18}=new Function("SPEC_18",code("apps/web/components/support-clinics/routes.ts").replace(/^import .*$/gm,"").replace(/\bexport /g,"")+";return {inGroup_18};")({people:[],setters:[]});
// One redirect mechanism: the proxy (canonicalRedirect). The build configuration carries no redirect list of its own.
async function configuredRedirects(){
 assert.doesNotMatch(code("apps/web/next.config.ts"),/redirects:/);
 return screens.flatMap(s=>s.legacyRoute&&!s.legacyRoute.includes("?")?[{source:s.legacyRoute,destination:canonicalRedirect(s.legacyRoute,""),permanent:false}]:[]);
}
async function visitPage(path,screen){
 const lists={SCREEN_IDS:aliases.filter(a=>a.module==="M15").map(a=>a.id),M33_SCREEN_IDS:aliases.filter(a=>a.module==="M33").map(a=>a.id),
  screens:aliases.filter(a=>a.module==="M36").map(a=>({id:a.id})),inGroup_18};
 const body=code(path).replace(/^import .*$/gm,"").replace(/export default (async )?function \w+/,"return $1function").replace(/^export const generateMetadata=.*$/gm,"").replace(/^export /gm,"");
 const stop=value=>{throw {value};};
 const page=new Function("redirect","notFound","screenPath",...Object.keys(lists),body)(to=>stop(to),()=>stop("not-found"),screenPath,...Object.values(lists));
 try{await page({params:Promise.resolve({screen})});}catch(e){if("value" in e)return e.value;throw e;}
 return "rendered in place";
}

test("the audit's 28 aliases are exactly the covered set",()=>{
 assert.equal(aliases.length,28);
 const canonical=new Set(JSON.parse(read("registers/canonical-screens.json")).screen_register.map(s=>s.id));
 for(const alias of aliases)assert.ok(canonical.has(alias.id),alias.id);
});
for(const language of ["en","fr"])test("all 28 aliases have one exact temporary redirect to the canonical "+language.toUpperCase()+" workstation",async()=>{
 const rules=await configuredRedirects();
 for(const {id,legacy,canonical} of aliases){
  assert.deepEqual(rules.filter(rule=>rule.source===legacy),[{source:legacy,destination:canonical,permanent:false}],id);
  const screen=screens.find(s=>s.id===id);
  assert.equal(screen.route,canonical,id);
  assert.equal(screen.legacyRoute,legacy,id);
  assert.ok(screen[language].trim(),id);
  assert.equal(resolveScreenId(catalog,canonical+"?lang="+language),id);
 }
});
test("redirects cannot loop, chain, match unknown screens or leave this site",async()=>{
 const rules=await configuredRedirects(),sources=new Set(rules.map(rule=>rule.source));
 assert.equal(sources.size,rules.length);
 for(const rule of rules){
  assert.match(rule.destination,/^\/workforce\/[a-z0-9-]+\/[a-z0-9-]+$/);
  assert.match(rule.source,/^\/workforce\/[A-Za-z0-9/-]+$/,"a literal path, never a pattern");
  assert.ok(!sources.has(rule.destination),rule.destination);
 }
});
test("every alias page leads to the canonical screen and still refuses unknown, foreign and external values",async()=>{
 for(const [module,[directory]] of Object.entries(families)){
  const page="apps/web/app/workforce/"+directory+"/[screen]/page.tsx";
  for(const alias of aliases.filter(a=>a.module===module))assert.equal(await visitPage(page,alias.id),alias.canonical,alias.id);
  const foreign=module==="M15"?"M20-S01":"M15-S01";
  for(const bad of [module+"-S99",module+"-s01",foreign,"https://example.invalid","//example.invalid","..","constructor"])
   assert.equal(await visitPage(page,bad),"not-found",module+" "+bad);
  if(module==="M17")assert.equal(await visitPage(page,"cardiology"),"rendered in place","a clinic of drawing 18 is drawn at its plain address");
  if(module!=="M36")assert.equal(await visitPage("apps/web/app/workforce/"+directory+"/page.tsx"),screenPath(module+"-S01"),directory+" hub");
 }
});
test("no page, component or library links to a retired alias",()=>{
 const retired=new RegExp("/workforce/(?:"+Object.values(families).map(([d])=>d).join("|")+")/(?:M\\d|\"|'|`|\\$)");
 const scan=directory=>readdirSync(directory,{withFileTypes:true}).flatMap(e=>e.name==="node_modules"||e.name.startsWith(".")?[]:
  e.isDirectory()?scan(directory+"/"+e.name):/\.(?:tsx?|mjs)$/.test(e.name)?[directory+"/"+e.name]:[]);
 const offenders=["apps/web/app","apps/web/components","apps/web/lib","packages/ux-core/src"].flatMap(scan).filter(path=>retired.test(read(path)));
 assert.deepEqual(offenders,[]);
});
test("the runtime navigation map and wiring manifests use the canonical address",()=>{
 const map=JSON.parse(read("registers/navigation-runtime-map-v1.json")).entries;
 const stems=new Map(JSON.parse(read("registers/canonical-modules.json")).module_register.map(m=>[m.id,m.fileStem]));
 for(const {id,module,legacy,canonical} of aliases){
  const row=map.find(r=>r.screenId===id);
  assert.deepEqual([row.href,row.pathname,row.legacyHref,row.status],[canonical,canonical,legacy,"NOT_VERIFIED"],id);
  assert.equal(JSON.parse(read("wiring-guide/manifests/"+stems.get(module)+".json")).screens.find(s=>s.id===id).route,canonical,id);
 }
});

const U="17200000-0000-4000-8000-000000000001",now=1_800_000_000_000;
test("M17 opens an episode without writing its identifier into an address",async()=>{
 const {parseEpisode,handOffEpisode,takeEpisode,EPISODE_KEY,TTL_MS}=await import("../apps/web/lib/specialty/task-context.ts");
 assert.doesNotMatch(read("apps/web/components/specialty/SpecialtyWorkbench.tsx"),/[?&]episode=/);
 assert.equal(parseEpisode(JSON.stringify({episode:U,at:now}),now),U);
 for(const v of [{episode:U,at:now-TTL_MS-1},{episode:U,at:now+60000},{episode:U},{episode:"x",at:now},[],null])
  assert.equal(parseEpisode(JSON.stringify(v),now),null);
 assert.equal(parseEpisode("{",now),null);
 const store=new Map(),replaced=[];
 const visit=address=>{const url=new URL(address,"https://ui.example");
  globalThis.window={location:url,history:{state:{kept:1},replaceState:(state,_,href)=>{replaced.push([state,href]);window.location=new URL(href,url);}},
   sessionStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};};
 try{
  visit("/workforce/specialties/specialty-service-worklist");handOffEpisode(U);
  visit("/workforce/specialties/specialty-longitudinal-overview");
  assert.equal(takeEpisode(),U);assert.equal(takeEpisode(),null,"one use");assert.equal(store.has(EPISODE_KEY),false);
  assert.deepEqual(replaced,[]);
  // An old bookmark reaches this screen through the redirect with its query; it is honoured once, then scrubbed.
  visit("/workforce/specialties/specialty-longitudinal-overview?episode="+U+"&lang=fr#app-content");
  assert.equal(takeEpisode(),U);
  assert.deepEqual(replaced,[[{kept:1},"/workforce/specialties/specialty-longitudinal-overview?lang=fr#app-content"]]);
  visit("/workforce/specialties/specialty-longitudinal-overview?episode=not-an-id");
  assert.equal(takeEpisode(),null);assert.equal(replaced[1][1],"/workforce/specialties/specialty-longitudinal-overview");
 }finally{delete globalThis.window;}
});
