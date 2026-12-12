// Guard: no built screen is hidden. Every registered screen is mapped to its real component in the canonical
// screen page (apps/web/app/workforce/clinical/[screenId]/page.tsx), so none silently shows the
// "not switched on at your hospital" notice, and every staff screen can be reached from a role menu or from a
// named parent screen that links to it. Run from the repository root: node --test tests/hidden_ui_reachability.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const web=p=>join(root,"apps/web",p);
const read=p=>readFileSync(p,"utf8");
const json=p=>JSON.parse(read(p));

const PAGE=web("app/workforce/clinical/[screenId]/page.tsx");
const catalog=json(web("lib/app-shell/catalog.json"));
const roleNav=json(web("lib/app-shell/role-nav.json"));
const register=json(join(root,"registers/canonical-screens.json")).screen_register;
const operational=new Set(json(join(root,"registers/operational-screen-progress-v0.1.json")).rows.map(r=>r.id));
const opsCatalog=json(web("lib/operations-screen-catalog.json"));
const mortuaryCatalog=json(web("lib/mortuary-screen-catalog.json"));
const packagePrefixes=[...read(web("lib/specialty/package-screens.ts")).matchAll(/prefix:\s*"(M17-P\d{2})"/g)].map(m=>m[1]);

const catalogScreens=[
 ...catalog.shared.screens.map(s=>({...s,module:"G"})),
 ...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>({...s,module:m.id})))),
];

const stripComments=src=>src.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");
const ID=/"((?:G|M\d{2}(?:-P\d{2})?)-S\d{2})"/g;

/**
 * How the canonical screen page dispatches each screen id, read from its source. Returns a function
 * (id, module) => description of the renderer, or null when the id would fall through to UnintegratedScreen.
 */
export function dispatcher(pageSource){
 // Windows checkouts (core.autocrlf) give CRLF; the block patterns below are written for LF.
 const src=stripComments(pageSource.replace(/\r\n/g,"\n"));
 const opStart=src.indexOf("if(operational.has(screenId)){");
 const opEnd=src.indexOf("return <UnintegratedScreen");
 assert.ok(opStart>0&&opEnd>opStart,"the canonical screen page still ends in the operational subset and the UnintegratedScreen fallback");
 const opBlock=src.slice(opStart,opEnd),rest=src.slice(0,opStart);
 const direct=new Set([...rest.matchAll(ID)].map(m=>m[1]));
 const operationalOnly=new Set([...opBlock.matchAll(ID)].map(m=>m[1]));
 const wholeModules=new Set([...rest.matchAll(/if\(screen\.module==="(M\d{2})"\)return\b/g)].map(m=>m[1]));
 // A block such as if(screen.module==="M19"){ ... return <X/>; } counts when the block ends in an unconditional return.
 for(const m of rest.matchAll(/if\(screen\.module==="(M\d{2})"\)\{\n([\s\S]*?)\n \}/g))if(/^\s*return </m.test(m[2]))wholeModules.add(m[1]);
 const mortuary=/if\(screen\.module==="M27"\)\{/.test(rest)&&rest.includes("mortuaryCatalog.screens.find");
 const operations=rest.includes("opsCatalog.modules.find");
 const packages=rest.includes("packageScreen(screenId)");
 return (id,module)=>{
  if(direct.has(id))return "mapped";
  if(wholeModules.has(module))return "module "+module;
  if(packages&&packagePrefixes.some(p=>id.startsWith(p+"-")))return "specialty package";
  if(operations&&opsCatalog.modules.find(m=>m.id===module)?.screens.some(s=>s.id===id))return "operations workbench";
  if(mortuary&&module==="M27"&&mortuaryCatalog.screens.some(s=>s.id===id))return "mortuary workbench";
  if(operationalOnly.has(id)&&operational.has(id))return "operational subset";
  return null;
 };
}

/** Component files that mention a screen id: a real screen that exists but is not mapped is named in the failure. */
function componentsNaming(id){
 const found=[];
 (function walk(dir,rel){
  for(const e of readdirSync(dir,{withFileTypes:true})){
   if(e.name==="node_modules"||e.name===".next")continue;
   const p=join(dir,e.name),r=rel+"/"+e.name;
   if(e.isDirectory())walk(p,r);
   else if(/\.tsx?$/.test(e.name)&&!r.includes("[screenId]")&&read(p).includes('"'+id+'"'))found.push(r);
  }
 })(web(""),"apps/web");
 return found;
}

function unmapped(pageSource){
 const route=dispatcher(pageSource);
 return catalogScreens.filter(s=>!route(s.id,s.module)).map(s=>({id:s.id,route:s.route,components:componentsNaming(s.id)}));
}

test("the catalogue and the canonical register list the same screens",()=>{
 const reg=new Set(register.map(s=>s.id)),cat=new Set(catalogScreens.map(s=>s.id));
 assert.equal(cat.size,catalogScreens.length,"no catalogue screen is listed twice");
 assert.deepEqual([...cat].filter(id=>!reg.has(id)),[],"catalogue screens missing from the register");
 assert.deepEqual([...reg].filter(id=>!cat.has(id)),[],"register screens missing from the catalogue");
});

test("every catalogue screen is mapped to a real component, never to the not-switched-on notice",()=>{
 const missing=unmapped(read(PAGE));
 assert.deepEqual(missing,[],"screens that fall through to UnintegratedScreen (components that already name them are listed): "+JSON.stringify(missing,null,1));
});

test("negative case: removing a mapping is detected and names the existing component",()=>{
 const source=read(PAGE);
 const statAreas='"M28-S22":{module:"M28",Component:StatAreas},';
 assert.ok(source.includes(statAreas),"fixture: the statistician areas mapping is present");
 const missing=unmapped(source.replace(statAreas,""));
 assert.deepEqual(missing.map(m=>m.id),["M28-S22"]);
 assert.ok(missing[0].components.some(f=>f.endsWith("components/statistics/StatAreas.tsx")),"the existing component is named");
 const noOps=unmapped(source.replace("opsCatalog.modules.find","opsCatalog.modules.filter"));
 assert.ok(noOps.some(m=>m.id==="M21-S01"),"dropping the operations workbench is detected");
});

// Screens a person opens from a parent screen with a record or figure already chosen, or that the shell itself
// shows. They are deliberately not role-menu items; each one names the file that links to it.
const SHELL={
 "G-S01":"sign-in page","G-S02":"sign-in recovery","G-S03":"opened by the shell after sign-in","G-S05":"shell search box",
 "G-S07":"session lock","G-S08":"access refusal","G-S09":"emergency access from a refusal","G-S10":"service interruption","G-S12":"not-found page",
 "G-S06":"profile menu: Preferences (never in a sidebar)","G-S11":"profile menu: Help (never in a sidebar)",
};
const CONTEXTUAL={
 "M07-S04":{via:"components/allergies/AllergyWorkbench.tsx",marker:'go("M07-S04"',why:"one allergy entry, opened from the allergy summary"},
 "M07-S05":{via:"components/allergies/AllergyWorkbench.tsx",marker:'go("M07-S05"',why:"correction of one allergy entry, opened from its history"},
 "M28-S26":{via:"components/statistics/FigureTable.tsx",marker:"recordsHref(r)",why:"the records behind one figure, opened from that figure"},
 ...Object.fromEntries(packagePrefixes.flatMap(p=>["S02","S03"].map(s=>[p+"-"+s,{via:"components/specialty/SpecialtyPackageScreen.tsx",marker:"siblingStages.map(st=><Link",why:"treatment and follow-up stages, linked from the package assessment"}]))),
};

test("every staff screen is in a role menu or linked from a named parent screen",()=>{
 const inMenu=new Set(Object.values(roleNav.roles).flatMap(r=>r.groups.flatMap(g=>g.ids)));
 const byId=new Map(catalogScreens.map(s=>[s.id,s]));
 assert.deepEqual([...inMenu].filter(id=>!byId.has(id)),[],"role menus only list registered screens");
 const hidden=catalogScreens.filter(s=>s.route.startsWith("/workforce/")&&!inMenu.has(s.id)&&!SHELL[s.id]&&!CONTEXTUAL[s.id]).map(s=>s.id);
 assert.deepEqual(hidden,[],"staff screens no role can reach");
 for(const [id,c] of Object.entries(CONTEXTUAL)){
  assert.ok(byId.has(id),id+" is registered");
  assert.ok(read(web(c.via)).includes(c.marker),id+" is still linked from "+c.via);
  if(id.startsWith("M17-P"))assert.ok(inMenu.has(id.replace(/-S0[23]$/,"-S01")),id+": its package assessment is in a role menu");
 }
});

test("every work area's role exists and every role menu belongs to a work area",()=>{
 // A role menu is reached either as a work area's default menu or as the signed-in person's own role (role-nav "homes" gives its home area).
 const used=new Set([...Object.values(roleNav.areas),...Object.keys(roleNav.homes)]);
 assert.deepEqual([...used].filter(r=>!roleNav.roles[r]),[]);
 assert.deepEqual(Object.keys(roleNav.roles).filter(r=>!used.has(r)),[]);
 const homes=new Set([...catalog.groups.flatMap(g=>g.modules.map(m=>m.id)),...Object.keys(catalog.extraHomes)]);
 assert.deepEqual(Object.entries(roleNav.homes).filter(([,area])=>!homes.has(area)),[],"every role home is a real work area");
 assert.deepEqual(Object.entries(roleNav.personas).filter(([,r])=>!roleNav.roles[r]),[],"every persona maps to an existing menu");
 assert.deepEqual(roleNav.rules.filter(([r])=>!roleNav.roles[r]),[],"every permission rule names an existing menu");
});
