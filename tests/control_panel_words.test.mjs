// A hospital manager changes a setting without typing signs or codes: lists are rows or ticks, choices and switches speak plain words, numbers have a unit.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fieldControl,listControl,nameAndWords,numberControl,ownField,sizeWords,unitFor} from "../apps/web/lib/facility-configuration/setting-view.ts";
import {WARD_ANSWERS,WARD_CHECKS,WARD_REASONS,WARD_WORDS,cellsOf,codeFrom,emptyRow,pickOptions,readRows,readTicks,rowProblem,tick,writeRows} from "../apps/web/lib/facility-configuration/setting-rows.ts";
import * as facility from "../apps/web/lib/facility-configuration/facility-settings.ts";
const {optionWord,proposal}=facility;
import {CHECKS,checkOf} from "../apps/web/components/nursing/ward-round.mjs";
const at=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const all=JSON.parse(at("apps/web/lib/facility-configuration/facility-settings.json")),mine=all.filter(s=>s.web.write||s.web.module),fields=mine.flatMap(s=>(s.web.write?.fields??[]).map(f=>[s,f]));
const isSwitch=s=>{const w=nameAndWords(s.labelEn).words,f=ownField(s);return s.web.module?/^integer$/i.test(s.type)&&numberControl(s.min,s.max,w).kind==="switch":!!f&&fieldControl(f,w,(_,o)=>o).kind==="switch";};
const CODE=/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\bM\d\d\b|\bdrawn\b|\bJSON\b|comma separated|séparés par des virgules/;

test("every switch says in both languages what changes when it is on and when it is off",()=>{
 const switches=mine.filter(isSwitch);
 assert.ok(switches.length>150);
 for(const s of switches){
  // Where the help says nothing, the label itself tells what "no" means: "0 = no: the cashier decides".
  const said=(help,label,on,off)=>on.test(help??"")&&off.test(help??"")||/\b0 ?[=:] ?\S+ ?: \S/.test(label);
  assert.ok(said(s.helpEn,s.labelEn,/\bon\b|(^|\s)1:/i,/\boff\b|(^|\s)0:/i),s.key+": "+s.helpEn);
  assert.ok(said(s.helpFr,s.labelFr,/activé|(^|\s)1 ?:/i,/désactivé|(^|\s)0 ?:/i),s.key+": "+s.helpFr);
 }
});
test("no help only tells how versions are kept",()=>{
 for(const s of mine)assert.doesNotMatch((s.helpEn??"")+(s.helpFr??""),/new version with|nouvelle version avec|outbox|boîte d’envoi|The form sets/,s.key);
});
test("every choice has its words in both languages, and no name shows a code",()=>{
 for(const [s,f] of fields)if(f.type==="select")for(const o of f.options??[])for(const l of ["en","fr"])if(!["en","fr"].includes(o)&&!["MRI","IRM","PET","TEP"].includes(optionWord(f,o,l)))assert.doesNotMatch(optionWord(f,o,l),/^[A-Z][A-Z0-9_]+$/,s.key+" "+f.name+" "+o);
 for(const s of mine)for(const label of [s.labelEn,s.labelFr])assert.doesNotMatch(label,CODE,s.key);
 for(const [s,f] of fields)for(const label of [f.labelEn,f.labelFr])if(f.rows||f.tick||f.type==="select")assert.doesNotMatch(label,CODE,s.key+" "+f.name);
});
test("known answers are ticked, with a name in both languages, and the standard value is among them",()=>{
 const ticked=[...mine.filter(s=>s.tick).map(s=>[s,s]),...fields.filter(([,f])=>f.tick)];
 assert.ok(ticked.length>=10);
 for(const [s,f] of ticked){
  for(const code of f.tick)assert.ok(f.optionLabels?.[code]?.[0]&&f.optionLabels[code][1],s.key+" "+code);
  const own=f===s?s.default:null,held=Array.isArray(own)?own:typeof own==="string"?own.split(","):[];
  for(const v of held)assert.ok(f.tick.includes(typeof v==="string"?v:v.code),s.key+" "+JSON.stringify(v));
 }
 const jobs=at("deploy/synthetic/init/job-access.catalog").split(/\r?\n/).filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|")[1]).sort();
 for(const f of [all.find(s=>s.key==="discharge_release_jobs"),fields.find(([s])=>s.key==="m37.urgentAlertJobs")[1]])assert.deepEqual([...f.tick].sort(),jobs);
});
test("no form asks for typed signs: every list and every block has rows or ticks",()=>{
 for(const [s,f] of fields)if(["json","list","lines","codes"].includes(f.type))assert.ok(["rows","checks"].includes(fieldControl(f,{},(_,o)=>o).kind),s.key+" "+f.name);
});
test("the rows give back the very text the form sent before",()=>{
 const same=(shape,text,join)=>assert.equal(writeRows(shape,readRows(shape,text),join),text,shape);
 same("codes","BROKEN|Broken|Cassé\nLOST|Lost|Perdu");same("lines","Bed 1\nBed 2");same("list","IRPP,CAC",",");same("list","reagent, laboratory");same("times","08:00, 20:00");
 same("pairs","EMERGENCY=EMG,RECEPTION=RCP",",");same("pairs","HOSPITAL",",");same("ranges","HR:0:3:100:180, BPS:PREGNANT:90:139");same("numbers","30, 60, 90");
 const json=(shape,v)=>assert.deepEqual(JSON.parse(writeRows(shape,readRows(shape,JSON.stringify(v)))),v,shape);
 json("checksByCode",{"*":["VITALS"],"ICD-10:E11":["BLOOD_SUGAR","FLUIDS"]});json("questions",{questions:[{code:"PACEMAKER",en:"Pacemaker?",fr:"Stimulateur ?"}]});
 json("texts",{Findings:"Normal, clear"});json("rooms",{CT:{LOCAL:["CT-HEAD","CT-CHEST"]},US:{LOINC:["24558-9"]}});
 json("rules",[{kind:"WOUND",field:"look",anyOf:["BLACK_TISSUE"],reason:"WOUND_NECROTIC_TISSUE"},{kind:"INCIDENT",always:true,reason:"INCIDENT_REPORTED"}]);
 const letters=all.find(s=>s.key==="staff_id_department_letters");same(letters.rows,letters.default,",");
 for(const k of ["nursingWardRound.diagnosisChecks","nursingWardRound.worryingAnswers"]){const s=all.find(x=>x.key===k),shape=k.endsWith("Checks")?"checksByCode":"rules";if(s.default)json(shape,s.default);}
});
test("the body a service receives is the same from the rows and ticks as from the old box",()=>{
 const write=key=>all.find(s=>s.key===key).web.write;
 const both=(key,name,shape,text)=>{const w=write(key),given=v=>proposal(w,{...Object.fromEntries(w.fields.map(f=>[f.name,f.type==="select"?f.options[0]:f.type==="integer"?String(f.min??1):""])),[name]:v},"c1",{});
  assert.ok("body" in given(text),key+JSON.stringify(given(text)));assert.deepEqual(given(writeRows(shape,readRows(shape,text))),given(text),key);};
 both("doctorDesk.reviewActions","reviewActions","codes","CALLED|I called|J’ai appelé");both("m03.triage.vitalRanges","value","ranges","HR:0:3:100:180, RR:0:3:30:60");both("m03.reception.appointmentPoints","appointmentPoints","pairs","CARDIOLOGY=ROOM_3, SURGERY=ROOM_4");
});
test("an unreadable value stays as text, a repeated or half filled row is refused",()=>{
 assert.equal(readRows("codes","a|b"),null);assert.equal(readRows("texts","{oops"),null);
 assert.equal(rowProblem("codes",[["A","a","a"],["A","b","b"]],"en").why,"twice");assert.equal(rowProblem("codes",[["A","a",""]],"en").why,"empty");
 assert.equal(rowProblem("codes",[["A","a","a"],emptyRow("codes")],"en"),null);assert.equal(codeFrom("Broken seal"),"BROKEN_SEAL");
 for(const s of ["ranges","rules","rooms"])assert.equal(cellsOf(s,"en").length,cellsOf(s,"fr").length);
});
test("a tick changes one answer only, and a name the hospital changed is kept",()=>{
 const t={how:"codes",options:[],names:{A:["A one","A un"],B:["B two","B deux"]}};
 assert.equal(tick(t,"A|My name|Mon nom","B",true),"A|My name|Mon nom\nB|B two|B deux");assert.equal(tick(t,"A|My name|Mon nom","A",false),"");
 const any={how:"text",options:[],alone:"ANY"};
 assert.equal(tick(any,"PDF,CSV","ANY",true),"ANY");assert.equal(tick(any,"ANY","PDF",true),"PDF");assert.deepEqual(readTicks(any,"PDF, CSV"),["PDF","CSV"]);
});
test("a number stands beside its unit, or is read in words",()=>{
 const none=mine.filter(s=>/^integer$/i.test(s.type)&&!isSwitch(s)&&(s.web.module||ownField(s)?.type==="integer")&&fieldControl({name:"v",type:"integer",min:s.min??ownField(s)?.min,max:s.max??ownField(s)?.max},nameAndWords(s.labelEn).words,(_,o)=>o).kind==="number")
  .filter(s=>["en","fr"].some(l=>!unitFor(s,l==="fr"?s.labelFr:s.labelEn,l)&&!sizeWords(l==="fr"?s.labelFr:s.labelEn,String(s.default??60),l))).map(s=>s.key);
 // Account numbers and a step of the salary scale count nothing.
 assert.deepEqual(none.filter(k=>!/_account$|^pay_grade_max_step$|^m21\.procurementPolicy$/.test(k)),[]);
});
test("the checks of the ward round carry the nurse's own words",()=>{
 const source=at("apps/web/components/nursing/ward-round.mjs");
 for(const [code,w] of Object.entries(WARD_REASONS))for(const x of w)assert.ok(source.includes("reason_"+code+":\""+x+"\""),code+" "+x);
 for(const c of CHECKS.filter(c=>c.server))assert.ok(WARD_CHECKS[c.server],c.server);
 for(const [kind,list] of Object.entries(WARD_ANSWERS)){const check=CHECKS.find(c=>c.server===kind)??checkOf(kind.toLowerCase());
  for(const f of list){const own=check.fields.find(x=>x.id===f.id);assert.ok(own,kind+"."+f.id);if(f.options){assert.deepEqual([...f.options],[...own.options],kind+"."+f.id);for(const o of f.options)assert.ok(WARD_WORDS[o],o);}}}
});
test("what a value may be is said in both languages without codes, patterns or file names",()=>{
 const {limits}=facility,said=[...mine.map(s=>[s.key,s]),...fields.map(([s,f])=>[s.key+" "+f.name,f])].filter(([,x])=>typeof x.allowed==="string");
 assert.ok(said.length>100);
 for(const [name,x] of said){
  assert.ok(x.allowedFr,name);
  for(const l of ["en","fr"])assert.doesNotMatch(limits(x,l),/\b[A-Z]+_[A-Z_]+\b|config key|\bISO \d|BCP|IANA|Pattern|\{\d|true or false|job-access|minor units/,name+": "+limits(x,l));
  assert.notEqual(limits(x,"fr"),x.allowed,name);
 }
 assert.equal(limits({min:0,max:1},"fr"),"Oui ou non");assert.equal(limits({min:5,max:60},"en"),"5 – 60");
 assert.equal(limits({allowed:["image/png","image/jpeg"]},"en"),"PNG, JPEG");assert.equal(limits({allowed:["ALL"]},"fr",()=>"Toutes"),"Toutes");
});
test("codes of departments, wards, services and prices are picked from the hospital's own lists, and one that left the list stays",()=>{
 const from=Object.fromEntries([...mine.map(s=>[s.key,s]),...fields.map(([s,f])=>[s.key,f])].filter(([,x])=>x.columnsFrom).map(([k,x])=>[k,x]));
 assert.deepEqual(Object.keys(from).sort(),["cnps_component_codes","director_fee_delivery","director_fee_general_consultation","director_fee_specialist_consultation","m03.reception.appointmentPoints","m12.config.SCHEDULING_RESOURCE","medicine_request_units","medicine_stock_units","reception_stock_unit","staff_id_department_letters","stat_paper_register_wards","tax_component_codes","work_order_part_unit"]);
 for(const [k,x] of Object.entries(from)){assert.ok((!x.columnsEn||x.columnsFrom.length<=x.columnsEn.length)&&x.columnsFrom.length<=3,k);
  for(const c of x.columnsFrom.filter(Boolean))assert.ok(c.path.startsWith("/api/")&&c.value,k);
  if(x.rows)assert.equal(listControl(x,"text",v=>v).rows.from,x.columnsFrom,k);}
 const wards=[{value:"MED",label:"Medicine"}];
 assert.equal(pickOptions(wards,"MED"),wards);assert.equal(pickOptions(wards,""),wards);
 assert.deepEqual(pickOptions(wards,"OLD"),[{value:"OLD",label:"OLD"},...wards]);
 assert.equal(cellsOf("checksByCode","en")[0].search,"diagnosis");
});
test("where a service names a setting without \"1 = yes, 0 = no\", every screen draws yes and no",()=>{
 const java=["operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java","hr-payroll-core/src/main/java/org/medicuria/hr/FacilitySettings.java","hr-payroll-core/src/main/java/org/medicuria/hr/LeavingSettings.java","hr-payroll-core/src/main/java/org/medicuria/hr/DecisionRules.java",
  "analytics-core/src/main/java/org/medicuria/analytics/FacilitySettings.java","programmes-core/src/main/java/org/medicuria/programmes/FacilitySettings.java","reliability-core/src/main/java/org/medicuria/reliability/FacilitySettings.java"];
 for(const f of java)assert.doesNotMatch(at("services/"+f),/\(1 = (yes|oui|shown|affich)|\(0 off|or EITHER|ou EITHER|codes separated by commas/,f);
 assert.match(at("apps/web/components/settings/ModuleSettingsPanel.tsx"),/answers\.length>0&&<Field[^]*?<select value=\{number\}/);
 for(const f of ["stock-office/StockDrawnPages.tsx","drawn-support/register/RegisterPages.tsx","operations/SettingProposals.tsx"])assert.match(at("apps/web/components/"+f),/numberAnswers\(/,f);
});
