/** The words and numbers of the diet, kitchen and equipment registers (drawing 18): portions counted once, French on a French page, never a code. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {equipmentState,pairOf,said,joined,portionCount,specialDiets,faultOf} from "../apps/web/lib/support-clinics/words-18.ts";
import {caseWords} from "../apps/web/lib/programmes/drawn/cases.ts";
import {lg} from "../apps/web/components/support-clinics/register/text.ts";
const file=n=>readFileSync(new URL("../apps/web/components/support-clinics/"+n,import.meta.url),"utf8");

test("the kitchen cooks each meal once: the service's three counts are not added up",()=>{
 const p={"REGULAR/NORMAL":4,"DIABETIC/SOFT":2,"DIET:REGULAR":4,"DIET:DIABETIC":2,TOTAL:6};
 assert.equal(portionCount(p),6);
 assert.equal(portionCount({"DIET:REGULAR":4,"DIET:DIABETIC":2,"REGULAR/NORMAL":6}),6,"without the total, by diet only");
 assert.equal(portionCount(null),0);
 assert.match(lg(specialDiets(p),"en"),/^Diabetic 2$/);
 assert.notEqual(lg(specialDiets(p),"fr"),lg(specialDiets(p),"en"));
});
test("codes become words in both languages, and joined values never mix them",()=>{
 assert.equal(pairOf("equipment","SCRAP")[1],"Mise au rebut");
 assert.equal(said("diet",null),"");
 const v=joined([said("meal","LUNCH"),"Ward A",""]," · ");
 assert.equal(lg(v,"en"),"Lunch · Ward A");
 assert.equal(lg(v,"fr"),"Déjeuner · Ward A");
});
test("equipment marked unsafe is not shown as accepted until it is made safe",()=>{
 const unsafe=new Set(["a1"]);
 assert.equal(equipmentState("OK","a1",unsafe),"ALERT");
 assert.equal(equipmentState("OK","a2",unsafe),"OK");
 assert.equal(equipmentState("OFF","a1",unsafe),"OFF","retired equipment stays retired");
 const src=file("connections-18.ts"),list=src.slice(src.indexOf("const equipmentList="),src.indexOf("const assets:Conn"));
 assert.match(list,/holds\?activeOnly=true/,"the register reads the open holds");
 assert.match(list,/if\(!h\.ok\)return failed\(h\)/,"and shows no list without them");
});
/** The real connections against a service that answers as operations-core does. */
async function equipment(answer){
 const {registerHooks}=await import("node:module"),{existsSync}=await import("node:fs"),{fileURLToPath}=await import("node:url");
 registerHooks({resolve(s,c,next){
  if(s.startsWith(".")&&c.parentURL)for(const end of [".ts",".tsx","/index.ts"]){const u=new URL(s+end,c.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,c);}
  return next(s,c);
 }});
 globalThis.fetch=async(url,o)=>{const [status,body]=answer(String(url),o?.method??"GET");return new Response(JSON.stringify(body),{status});};
 return {conns:await import("../apps/web/components/support-clinics/connections-18.ts"),http:await import("../apps/web/components/support-clinics/register/http.ts")};
}
const machine=(id,status)=>({id,recordType:"ASSET",status,version:1,fields:{title:"Pump "+id,serial:id}});
const holdsUrl="/api/operations/proxy/M23/maintenance/holds?activeOnly=true&limit=100";
test("Commissioning shows unsafe equipment as unsafe, the same as the register, and keeps its steps",async()=>{
 let holds=[200,[{holdId:"h1",assetRef:"a1"},{holdId:"h2",assetRef:"a2"}]];
 const {conns}=await equipment(url=>url===holdsUrl?holds:/\/M23\/items(\?|$)/.test(url)?[200,[machine("a1","ACTIVE"),machine("a2","COMMISSIONED"),machine("a3","ACTIVE"),machine("a4","COMMISSIONED")]]:[200,[]]);
 const read=async k=>conns.CONNS_18[k].list({}),states=r=>Object.fromEntries(r.rows.map(x=>[x.id,x.state]));
 const page=await read("commissioning");
 assert.deepEqual(states(page),{a1:"ALERT",a2:"ALERT",a3:"OK",a4:"PENDING"});
 for(const id of ["a1","a2"])assert.equal(states(await read("assets"))[id],"ALERT");
 assert.equal(page.rows.find(x=>x.id==="a2").stepsOf,"PENDING","unsafe new equipment can still be refused");
 assert.match(file("register/Workspace.tsx"),/a\.from\.includes\(row\.stepsOf\?\?row\.state\)/);
 holds=[503,{error:"unavailable"}];
 assert.equal((await read("commissioning")).ok,false,"no list without the open holds");
});
test("signing one's own repair says that another person must sign; a missing right keeps its words",async()=>{
 let code="maker_checker_denied";
 const {conns,http}=await equipment((url,method)=>method==="POST"?[403,{error:code}]:[200,[]]);
 const row={id:"w1",state:"NEW",values:{},version:3},say=async(k,a,lang)=>http.refusal((await conns.CONNS_18[k].acts[a](row,{},"key")).error,lang);
 assert.equal(await say("execution","a0","en"),"Another person must sign this repair: you reported it or did the work.");
 assert.equal(await say("execution","a0","fr"),"Une autre personne doit signer cette réparation : vous l'avez signalée ou faite vous-même.");
 assert.equal(await say("commissioning","a1","en"),"A different person must do this step.");
 assert.equal(await say("commissioning","a1","fr"),"Une autre personne doit faire cette étape.");
 code="capability_denied";
 assert.equal(await say("execution","a0","en"),"Your job does not include this step.");
 assert.equal(await say("execution","a0","fr"),"Votre fonction ne comprend pas cette étape.");
});
test("a finished work order still shows the fault, not the findings",()=>{
 assert.equal(faultOf("Pump 4: no power","Fuse changed","Pump 4",true),"no power");
 assert.equal(faultOf("Pump 4: no power","No power since the morning","Pump 4",false),"No power since the morning");
});
test("the register reads the service's own names and asks no codes",()=>{
 const src=file("connections-18.ts");
 assert.ok(!/x\.(ward_code|meal_type|original_item_code)/.test(src));
 assert.ok(!src.includes("role code"));
 assert.ok(src.includes('"incident_escalation_roles"'));
 assert.ok(src.includes('settled:["OK"]'),"equipment in service is not waiting work");
 assert.ok(file("register/Workspace.tsx").includes("settled?.includes(r.state)"));
});
test("a meal the system stops goes to the first role of the hospital's own list",()=>{
 const java=p=>readFileSync(new URL("../services/nutrition-core/src/main/java/org/medicuria/nutrition/"+p,import.meta.url),"utf8");
 assert.ok(!java("DeliveryService.java").includes("CLINICAL_DIETITIAN"));assert.match(java("DeliveryService.java"),/firstCode\(db,"incident_escalation_roles"\)/);
});
test("a programme line names the person of its case, not the reference",()=>{
 const list=[{id:"c1",value:"c1",patient:"p1",what:"",at:"2026-12-20",state:""},{id:"c2",value:"MAL-7",patient:"",what:"Cluster",at:"",state:""}];
 const name=p=>p==="p1"?"Ada T":"",day=d=>d.split("-").reverse().join("/");
 assert.equal(caseWords(list,"c1",name,day),"Ada T · 20/12/2026");
 assert.equal(caseWords(list,"MAL-7",name,day),"Cluster");
 assert.equal(caseWords(list,"other",name,day),null,"a case that was not read keeps its reference");
});
test("a required list with nothing to choose says what must come first",()=>{
 assert.match(file("register/FormDialog.tsx"),/f\.req&&!f\.opts\.length&&<small/);
 assert.equal((file("connections-18.ts").match(/none:\[/g)??[]).length>=3,true);
});
test("a place or a reason written in words becomes one code, and a missing detail is not told as a missing right",()=>{
 const src=file("connections-18.ts"),line=src.match(/export const refOf=\(words:string\)=>(.*);/)[1];
 const refOf=new Function("words","return "+line);
 for(const [a,b] of [["Ward A","Ward_A"],["Salle d'opération 2, étage 1","Salle_d_operation_2_etage_1"],["INSP-7/2026","INSP-7/2026"]]){
  assert.equal(refOf(a),b);assert.match(refOf(a),/^[A-Za-z0-9_.:/-]{1,160}$/);
 }
 assert.match(src,/F\(i,"dueAt"\)\?\{\}:\{dueAt:instant\(facilityToday\(\)\)\}/);
 assert.match(file("register/http.ts"),/r\.status===403&&rightsRefusal\(r\.error\)/);
});
test("the refusals of a repair have their own words, and the person who starts the work is proposed as technician",()=>{
 const http=file("register/http.ts");
 for(const c of ["technician_not_on_verified_shift","asset_under_safety_hold","verifier_must_be_independent_of_technician","trusted_evidence_required"])assert.match(http,new RegExp("  "+c+':\\["[^"]+","[^"]+"\\]'));
 assert.match(file("connections-18.ts"),/usual\(fd\("tech","Technician","Technicien","select",true,techs\),me\)/);
});
/** Round 3: forms that can never be saved are not offered, and a list that billing did not give says so. */
test("Correct details only where the service keeps a correction; no Attach a file; commissioning asks what the service needs",()=>{
 const web=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8"),page=web("components/support-clinics/register/Workspace.tsx"),prog=web("components/programmes/drawn/Register.tsx"),conn=web("components/support-clinics/connections-18.ts");
 assert.match(page,/scr\.create&&!looks&&!!conn\?\.acts\?\.edit\?\[\{key:"edit",node:<Btn key="edit" ic="pencil"/);
 for(const s of [page,prog])assert.doesNotMatch(s,/w\.attach|attachFile/);
 assert.doesNotMatch(prog,/w\.correct\b/);
 const c=conn.slice(conn.indexOf("const commissioning:Conn"));
 for(const k of ["inspectionRef","serial","locationRef"])assert.ok(c.slice(0,c.indexOf("const work:Conn")).includes('has("'+k+'")'),k);
});
test("the financing pages say that billing gave nothing, in both languages, and the stack gives the service its address",()=>{
 const web=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 assert.match(web("apps/web/components/programmes/drawn/useRead.ts"),/state==="UNAVAILABLE"\?"owner":"unavailable"/);
 assert.equal(web("apps/web/lib/programmes/drawn/words.ts").split('owner:"').length,3);
 const compose=web("deploy/synthetic/compose.e2e.yaml");assert.match(compose,/MEDICURIA_PROGRAMMES_OWNER_M19_ORIGIN: https:/);assert.match(compose,/OWNER_TOKEN_DIR: \/run\/medicuria-peers\/programmes-owners/);
 assert.match(web("deploy/synthetic/e2e/peer-tokens.mjs"),/t\.module\?"\."\+t\.module:""/);
});
/** "Patient share (%)" was sent as a patient, so no cover tariff could be saved: every programme form must send the names the service keeps. */
test("each programme form sends the field names and choices of the service",async()=>{
 const {FORM_REGISTERS}=await import("../apps/web/lib/programmes/drawn/forms.generated.ts");
 const java=readFileSync(new URL("../services/programmes-core/src/main/java/org/medicuria/programmes/RegistersForms.java",import.meta.url),"utf8");
 const defs=java.split("new Def(").slice(1);let seen=0;
 for(const d of defs){
  const name=d.match(/^"(\w+)"/)[1],form=FORM_REGISTERS[name];if(!form)continue;seen++;
  const keep=new Map([...d.matchAll(/Field\.patient\(\)|(?:new Field|Field\.\w+)\("(\w+)"/g)].map(m=>[m[1]??"patientRef",m[0]]));
  for(const [field,kind,codes] of form.fields){
   assert.ok(keep.has(field),name+"."+field);assert.equal(kind==="PATIENT",field==="patientRef",name+"."+field);
   for(const c of codes)assert.ok(d.includes('"'+c+'"'),name+"."+field+" "+c);
  }
 }
 assert.equal(seen,Object.keys(FORM_REGISTERS).length);
});
/** The dietitian saw an older worklist, with its own title and "Skip to content", under Patients and diets. */
test("a kitchen page never holds a second page; the earlier screen opens on its own and is still reached",()=>{
 const web=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8"),page=web("app/workforce/clinical/[screenId]/page.tsx"),drawn=web("app/workforce/nutrition/[screen]/page.tsx");
 assert.match(page,/asked\.view==="detailed"\|\|asked\.patient\)return <DrawnWithDetailed backHref=\{home\}><Old\/>/);
 assert.doesNotMatch(page,/<DrawnWithClassic drawn=\{<SupportClinicsScreen/);
 for(const id of ["M26-S01","M26-S02","M26-S03","M26-S04"])assert.ok(page.includes('"'+id+'":{page:')&&drawn.includes('"'+id+'"'),id);
 assert.match(web("components/nutrition/ui.tsx"),/path\+"\?view=detailed"/);
 assert.doesNotMatch(web("components/support-clinics/connections-18.ts"),/link:link\("M26-/);
});
test("the diet order form drops 'a second person' only when the hospital's setting says one is enough",()=>{
 const c=file("connections-18.ts"),w=file("register/Workspace.tsx"),orders=c.slice(c.indexOf("const orders:Conn"),c.indexOf("const production:Conn"));
 assert.match(orders,/alone:\{a0:dietOrderAlone\}/);
 assert.match(c,/r\.ok&&r\.view\.settings\.find\(x=>x\.key==="diet_order_people"\)\?\.value===1/,"unread or 2: another person is still asked for");
 assert.match(w,/if\(a\.second\)void conn\?\.alone\?\.\[a\.id\]/);
 assert.doesNotMatch(file("register/words.ts"),/a change needs a second person|un changement exige une seconde personne/);
});
test("a repair is given to maintenance people on duty, and accepting equipment is offered only to who may do it",()=>{
 const at=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8"),conn=at("apps/web/components/support-clinics/connections-18.ts"),work=at("apps/web/components/support-clinics/register/Workspace.tsx");
 assert.match(conn,/maintenance\/technicians/);assert.equal((conn.match(/await technicianChoices\(/g)||[]).length,2);
 assert.match(conn,/COMMISSION_RIGHTS=\{a0:"m23:commission",a1:"m23:activate",a2:"m23:commission"\}/);
 assert.match(work,/can\(conn\?\.rights\?\.\[a\.id\]\)!==false/);
 assert.match(at("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/holds\|technicians\|/);
 assert.match(at("contracts/openapi/medicuria-m23-maintenance-v1.yaml"),/\/M23\/maintenance\/technicians:/);
});
