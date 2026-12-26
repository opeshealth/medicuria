// A new hospital can prescribe "at once" and "a single dose": the usual lists fill in the import form and the rule package; nothing is published by itself.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {USUAL_LISTS,usualCodeRefs,usualCsv,usualList} from "../apps/web/lib/content/usual-lists.mjs";
import {frequencyWords} from "../apps/web/lib/consultation/prescription-paper.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("the times of day hold at once and a single dose, in English and French",()=>{
 const by=Object.fromEntries(USUAL_LISTS.frequencies.map(([c,en,fr])=>[c,[en,fr]]));
 assert.deepEqual(by.STAT,["at once, a single dose","immédiatement, dose unique"]);assert.deepEqual(by.ONCE,["a single dose","dose unique"]);
});
test("the clinical service turns every usual time into dose times, and the printed prescription has words for each",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/medication/DoseTimes.java");
 for(const [code] of USUAL_LISTS.frequencies){
  if(!/^EVERY_\d+_HOURS$/.test(code))assert.ok(java.includes(`"${code}"`),code);
  assert.notEqual(frequencyWords(code,"fr"),code,code);
 }
});
test("codes are unique, both languages are present and a comma in a word stays in one column",()=>{
 for(const [kind,list] of Object.entries(USUAL_LISTS)){
  assert.equal(new Set(list.map(x=>x[0])).size,list.length,kind);
  for(const x of list)assert.ok(x.length===3&&x.every(Boolean),String(x));
 }
 assert.match(usualCsv("frequencies"),/^STAT,ACTIVE,"at once, a single dose","immédiatement, dose unique"$/m);
});
test("only a list of units, routes or times is offered, and a package uses published lists only",()=>{
 assert.equal(usualList("urn:hospital:frequencies"),"frequencies");assert.equal(usualList("urn:hospital:allergens"),null);assert.equal(usualList(null),null);
 const {codeRefs,dependsOn,missing}=usualCodeRefs([{systemUri:"urn:h:units",effectiveVersion:{id:"1"}},{systemUri:"urn:h:frequencies",effectiveVersion:{id:"2"}},{systemUri:"urn:h:routes",effectiveVersion:null}]);
 assert.deepEqual(dependsOn,["urn:h:units","urn:h:frequencies"]);assert.deepEqual(missing,["routes"]);
 assert.ok(codeRefs.some(x=>x.kind==="FREQUENCY"&&x.code==="STAT"));assert.ok(!codeRefs.some(x=>x.kind==="ROUTE"));
 assert.equal(usualCodeRefs(null).codeRefs.length,0);
});
test("the demo offers the same times",()=>assert.match(read("deploy/synthetic/e2e/seed-demo-clinical-config.mjs"),/codes: USUAL_LISTS\.frequencies/));
// The hospital completes the rules of a system that is already in use (26 December 2026).
import {USUAL_ROUTE_GROUPS,publishedCodes,usualLacking} from "../apps/web/lib/content/usual-lists.mjs";
import {draftFrom,packageInForce,routesFor,withUsual} from "../apps/web/lib/content/package-draft.mjs";
import {parseConceptCsv,parseJsonObject} from "../apps/web/lib/content/client.ts";
const list=(codes)=>codes.map(code=>({code,status:"ACTIVE",displayEn:code.toLowerCase(),displayFr:null,parentCode:null,synonyms:[]}));
const SYSTEMS=["units","routes","frequencies"].map(k=>({id:k,systemUri:"urn:h:"+k,effectiveVersion:{id:"v-"+k}}));
const FULL=Object.fromEntries(SYSTEMS.map(s=>[s.systemUri,list(USUAL_LISTS[usualList(s.systemUri)].map(x=>x[0]))]));
/** The rules in use before the change: three routes, four times, no route group. */
const small=()=>({schemaVersion:1,rules:[{id:"NOTE",when:{all:[{field:"order.high_alert",op:"eq",value:true}]},advise:{code:"NOTE",severity:"INFO",text:{en:"Note",fr:"Note"}}}],
 codeRefs:[...["ORAL","IV","IM"].map(code=>({kind:"ROUTE",system:"urn:h:routes",code})),...["ONCE_DAILY","EVERY_8_HOURS"].map(code=>({kind:"FREQUENCY",system:"urn:h:frequencies",code}))]});
test("a package of 60 rules is carried over whole: conditions, test cases, codes, route groups and fields this page does not know",()=>{
 const rules=Array.from({length:60},(_,i)=>({id:"R"+i,note:"kept "+i,when:{[i%2?"any":"all"]:Array.from({length:7},(_,k)=>({field:"patient.f"+k,op:k%2?"in":"gte",value:k%2?["A","B",{deep:[i,k]}]:i+k/10}))},
  advise:{code:"C"+i,severity:["INFO","WARNING","CRITICAL"][i%3],text:{en:"Text "+i,fr:"Texte é "+i}}}));
 const version={packageKey:"HOSPITAL-RULES",sourceAttribution:"Committee",dependsOn:[{type:"CODE_SYSTEM",key:"urn:h:units"},{type:"CODE_SYSTEM",key:"urn:h:routes"}],
  definition:{...small(),rules,routeGroups:{PARENTERAL:["IV","IM"]},hospitalNote:{by:"committee"}},goldenCases:Array.from({length:40},(_,i)=>({caseName:"case "+i,facts:{patient:{f0:i,deep:{x:[1,{y:2}]}}},expected:{FIRED:["R"+i],INDETERMINATE:[]}}))};
 const before=structuredClone(version),draft=draftFrom(version);
 assert.deepEqual(parseJsonObject(draft.def).value,before.definition);
 assert.deepEqual(JSON.parse(draft.golden),before.goldenCases.map(g=>({name:g.caseName,facts:g.facts,expected:g.expected})));
 assert.equal(draft.key,"HOSPITAL-RULES");assert.equal(draft.source,"Committee");assert.deepEqual(draft.deps.split("\n"),["urn:h:units","urn:h:routes"]);
 // The usual codes are added after that, and nothing that was there changes or moves.
 const after=withUsual(parseJsonObject(draft.def).value,SYSTEMS,FULL).definition,{codeRefs,...rest}=after,{codeRefs:old,...oldRest}=before.definition;
 assert.deepEqual(codeRefs.slice(0,old.length),old);assert.deepEqual({...rest,routeGroups:undefined},{...oldRest,routeGroups:undefined});
 assert.deepEqual(after.routeGroups.PARENTERAL,["IV","IM"],"the hospital's own group stays");
});
test("a large package stays under the size the page accepts",()=>{
 const definition={...small(),rules:Array.from({length:500},(_,i)=>({id:"R"+i,when:{all:Array.from({length:8},()=>({field:"patient.age_years",op:"gte",value:65}))},advise:{code:"C",severity:"INFO",text:{en:"x",fr:"x"}}}))};
 assert.ok(JSON.stringify(definition,null,1).length>400_000&&JSON.stringify(definition).length<400_000);
 assert.deepEqual(parseJsonObject(draftFrom({packageKey:"K",sourceAttribution:"s",definition}).def).value,definition);
});
test("only a package in force is the starting point, and never a guess between two",()=>{
 const a=(subjectKey,status="ACTIVE",subjectType="RULE_PACKAGE")=>({subjectType,subjectKey,subjectId:"id-"+subjectKey,status});
 assert.equal(packageInForce([a("M","ACTIVE","FORMULARY"),a("A"),a("OLD","SUPERSEDED")],"").subjectKey,"A");
 assert.equal(packageInForce([a("A"),a("B")],"B").subjectKey,"B");assert.equal(packageInForce([a("A"),a("B")],""),"choose");assert.equal(packageInForce([],"A"),null);
});
test("every route on the hospital's medicine list can be prescribed after the usual routes and groups are added",()=>{
 const words=["ORAL","PARENTERAL","TOPICAL","VAGINAL","RECTAL","OPHTHALMIC","OROMUCOSAL","NASAL","OTIC","SUBCUTANEOUS","INHALATION"],now=small();
 assert.deepEqual(words.filter(w=>routesFor(now,w).length),["ORAL"]);
 const {definition,missing}=withUsual(now,SYSTEMS,FULL);
 assert.deepEqual(missing,[]);assert.deepEqual(words.filter(w=>!routesFor(definition,w).length),[]);
 assert.deepEqual(routesFor(definition,"PARENTERAL"),["IV","IM","SC"]);assert.deepEqual(routesFor(definition,"SUBCUTANEOUS"),["SC"]);
 assert.deepEqual(withUsual(definition,SYSTEMS,FULL).definition,definition,"a second press adds nothing");
 assert.deepEqual(now,small(),"the version it starts from is not touched");
});
test("the route groups keep the rules of the clinical service, and are those of the prepared route list",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/medication/MedicationRoutes.java");
 assert.ok(java.includes('Pattern.compile("[A-Z0-9_]{1,40}")')&&java.includes("m.containsKey(s)"),"MedicationRoutes changed: compare the rules again");
 const sound=groups=>{for(const [name,codes] of Object.entries(groups)){assert.match(name,/^[A-Z0-9_]{1,40}$/);assert.ok(codes.length&&new Set(codes).size===codes.length);for(const c of codes)assert.ok(/^[A-Z0-9_]{1,40}$/.test(c)&&!(c in groups),name+" "+c);}};
 sound(USUAL_ROUTE_GROUPS);
 const usual=new Set(USUAL_LISTS.routes.map(x=>x[0]));for(const [name,codes] of Object.entries(USUAL_ROUTE_GROUPS)){assert.ok(!usual.has(name));assert.ok(codes.every(c=>usual.has(c)));}
 assert.deepEqual(USUAL_ROUTE_GROUPS,JSON.parse(read("deploy/synthetic/import/medicine-routes.json")).routeGroups);
 // A hospital that wrote its own groups another way keeps a valid package.
 for(const routeGroups of [{INJECTION:["SUBCUTANEOUS"]},{SC:["SUBCUTANEOUS"]},{PARENTERAL:["IV"]}]){const g=withUsual({...small(),routeGroups},SYSTEMS,FULL).definition.routeGroups;sound(g);for(const k of Object.keys(routeGroups))assert.deepEqual(g[k],routeGroups[k]);}
 const own=small();own.codeRefs.push({kind:"ROUTE",system:"urn:h:routes",code:"SUBCUTANEOUS"});assert.ok(!("SUBCUTANEOUS" in withUsual(own,SYSTEMS,FULL).definition.routeGroups),"a route of the package never becomes a group");
});
test("a package names only codes the hospital has published and still uses",()=>{
 const part={...FULL,"urn:h:routes":[...list(["ORAL","IV","IM"]),{...list(["SC"])[0],status:"DEPRECATED"}]};
 const {definition,missing}=withUsual(small(),SYSTEMS,part),routes=definition.codeRefs.filter(r=>r.kind==="ROUTE").map(r=>r.code);
 assert.deepEqual(routes,["ORAL","IV","IM"]);assert.deepEqual(missing,["routes"]);assert.deepEqual(routesFor(definition,"PARENTERAL"),["IV","IM"]);
});
test("a published list is filled in with every code it has, also a retired one, and then the missing ones",async()=>{
 const own=[{code:"IM",status:"ACTIVE",displayEn:'into a "muscle", deep',displayFr:"muscle\nprofond",parentCode:null,versionId:"v"},{code:"OLD",status:"DEPRECATED",displayEn:"old",displayFr:null,parentCode:"IM",versionId:"v"},
  ...Array.from({length:120},(_,i)=>({code:"X"+i,status:"ACTIVE",displayEn:"x"+i,displayFr:null,parentCode:null,versionId:"v"}))];
 const call=async(_m,path,o)=>path==="concepts"?{ok:true,status:200,data:{items:own.slice(o.query.page*100,(o.query.page+1)*100).map(x=>({...x})),total:o.query.includeInactive?own.length:0}}:{ok:true,status:200,data:{synonyms:path.endsWith("/IM")?["i.m.","muscle"]:[]}};
 const read=await publishedCodes(call,{id:"s"},true);assert.equal(read.data.length,122);
 const {concepts,problems}=parseConceptCsv(usualCsv("routes",read.data));assert.deepEqual(problems,[]);
 assert.deepEqual(concepts.slice(0,122),own.map(c=>({code:c.code,status:c.status,displayEn:c.displayEn,displayFr:c.displayFr,parent:c.parentCode,synonyms:c.code==="IM"?["i.m.","muscle"]:[]})));
 assert.deepEqual(concepts.slice(122).map(c=>c.code),usualLacking("routes",own));assert.equal(new Set(concepts.map(c=>c.code)).size,concepts.length);
 const refused={ok:false,status:403};assert.equal(await publishedCodes(async()=>refused,{id:"s"}),refused,"a refused read fills in nothing");
});
// What a draft leaves out is said before it is sent (26 December 2026).
import {againstForce,approvedUntil,endOf,leftOut} from "../apps/web/lib/content/package-draft.mjs";
test("a draft with fewer rules, codes or route groups names each one; a complete draft names nothing",()=>{
 const now={...small(),routeGroups:{PARENTERAL:["IV","IM"],MOUTH:["ORAL"]}};
 assert.equal(leftOut(now,structuredClone(now)),null);assert.equal(leftOut(now,withUsual(now,SYSTEMS,FULL).definition),null,"more is not less");
 const less={...now,rules:[],codeRefs:now.codeRefs.filter(c=>c.code!=="IM"),routeGroups:{PARENTERAL:["IV"]}};
 assert.deepEqual(leftOut(now,less),{rules:["NOTE"],codes:[{kind:"ROUTE",code:"IM"}],groups:[{name:"PARENTERAL",whole:false,routes:["IM"]},{name:"MOUTH",whole:true,routes:["ORAL"]}]});
 assert.equal(leftOut(now,{}).rules.length,1,"a draft without any part does not pass as complete");
});
test("the draft is compared with the same package in force; what could not be read is said, never taken as complete",async()=>{
 const service=(items,version)=>async(_,p)=>p==="activations/active"?(items?{ok:true,data:{items}}:{ok:false}):version?{ok:true,data:version}:{ok:false};
 const on=[{subjectType:"RULE_PACKAGE",status:"ACTIVE",subjectKey:"K",subjectId:"1"}],v={versionNo:3,definition:small()};
 assert.equal((await againstForce(service(on,v),"K",{...small(),rules:[]})).version,3);assert.equal(await againstForce(service(on,v),"K",small()),null);
 assert.equal(await againstForce(service(on,v),"OTHER",{}),null);assert.equal(await againstForce(service(null),"K",{}),"unread");assert.equal(await againstForce(service(on,null),"K",small()),"unread");
 // Create draft asks first and sends nothing; an edit asks again; the reviewer sees the same list.
 const page=read("apps/web/components/content/Packages.tsx");
 assert.match(page,/const left=lost\?null:await againstForce\(call,f\.key,def\.value\);\s*if\(left\)\{setLost\(left\);return/);assert.match(page,/setFailure\(null\);setLost\(null\);\};/);
 assert.match(read("apps/web/components/content/Approvals.tsx"),/<LeftOutList found=\{against\.data\}\/>/);
});
test("the end of an approval is a day: the one being given, and the first to end of those that count",()=>{
 const t=Date.parse("2026-12-26T09:00:00Z");
 assert.equal(endOf(365,t),"2027-12-26T09:00:00.000Z");for(const bad of [0,-1,1.5,NaN])assert.equal(endOf(bad,t),null);
 const a=(expiresAt,over)=>({decision:"APPROVE",expiresAt,revokedAt:null,...over});
 assert.equal(approvedUntil([a("2027-06-01T00:00:00Z"),a("2027-03-01T00:00:00Z"),a("2027-01-01T00:00:00Z",{revokedAt:"x"}),a("2027-01-02T00:00:00Z",{decision:"REJECT"})]),"2027-03-01T00:00:00Z");
 assert.equal(approvedUntil(undefined),null);
 assert.match(read("apps/web/components/content/Approvals.tsx"),/t\("ap\.endsAt",\{date:fmtTime\(lang,endOf\(days\)\)\}\)/);
});
