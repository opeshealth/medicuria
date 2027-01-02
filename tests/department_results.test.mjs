// "Results" of My department: only figures the person may read, in words when there is nothing. Synthetic answers, the real page part, no service.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const ts=app("typescript"),React=app("react"),{renderToStaticMarkup}=app("react-dom/server");
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
const TODAY="2026-12-25",dayOf=v=>String(v).slice(0,10);
let lang="en",held={};
const Access=React.createContext(null),cache=new Map();
/** Loads a page part as the app does; the language, the hospital's day and the person's rights come from this test. */
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/link")return {__esModule:true,default:p=>React.createElement("a",p)};
  if(name.endsWith("viewer-access"))return {ViewerAccess:Access,mayRead:r=>held["read."+r]!=="role"};
  if(name==="./Frame")return {usePeople:()=>({t:(en,fr)=>lang==="fr"?fr:en,lang,say(){}})};
  if(name==="./lists")return {fmtDate:v=>v};
  if(name==="./blocks")return {Btn:({label,onClick})=>React.createElement("button",{onClick},label),Kpis:({children})=>React.createElement("div",null,children),PrintTable:({label})=>React.createElement("button",null,label)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({timeZone:"Africa/Douala"}),facilityZone:()=>"Africa/Douala",facilityToday:()=>TODAY,facilityDayOf:dayOf};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name)),ext=["",".ts",".tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
const R=load("apps/web/lib/hr/department-results.ts"),{loadResults,ResultsView}=load("apps/web/components/hr/people/DepartmentResults.tsx");
const D="00000000-0000-4000-8000-000000000001",dept=(name,code)=>({id:D,code,name,role:"HEAD"});
let answers={},asked=[];
globalThis.fetch=async url=>{const at=String(url);asked.push(at);const k=Object.keys(answers).sort((a,b)=>b.length-a.length).find(x=>at.includes(x)),[status,body]=k?answers[k](at):[403,{error:"permission_denied"}];
 return {ok:status<300,status,headers:new Map(),json:async()=>body,text:async()=>JSON.stringify(body)};};
const words=h=>h.replace(/<[^>]+>/g,"").replaceAll("&#x27;","'").replaceAll("&amp;","&");
/** The words of the tab after every read has answered: the page's own loader and its own view. */
async function show(d,rights,given){
 answers=given;asked=[];held=rights;
 const r=await loadResults(d,m=>rights[m]==="available"||rights[m]==="check",new AbortController().signal);
 const html=renderToStaticMarkup(React.createElement(ResultsView,{r,again(){}}));
 return {text:words(html),rows:[...html.matchAll(/<tr>(.*?)<\/tr>/gs)].map(m=>[...m[1].matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(c=>words(c[1]))).filter(x=>x.length)};
}
const DENIED=Object.fromEntries(["statistics","opsStatistics","pharmacyStatistics","billing"].map(x=>["read."+x,"role"]));
const duty={"rosters/shifts":at=>[200,{items:at.includes(TODAY)?[{staffNumber:"A",startsAt:TODAY,state:"CLOCKED_IN"},{staffNumber:"B",startsAt:TODAY,state:"DUE"},{staffNumber:"B",startsAt:TODAY,state:"UPCOMING"}]:[]}],
 "/rosters?":()=>[200,{items:[{id:"r1",departmentId:D,periodStart:"2026-12-21",periodEnd:"2026-12-27",revision:1,status:"PUBLISHED"}]}],
 "rosters/r1":()=>[200,{shifts:[{startsAt:TODAY+"T07:00:00Z",staffId:null}]}],"rosters/r1/check":()=>[200,{cover:[{day:TODAY}]}]};
const task=(o)=>({status:"PERFORMED",dueAt:"2026-12-25T10:00:00Z",doneAt:"2026-12-25T09:00:00Z",...o});
const tasks={"scope=open":()=>[200,{tasks:[],counts:{open:3,overdue:1,unassigned:0}}],"scope=finished":()=>[200,{tasks:[task({}),task({doneAt:"2026-12-24T09:00:00Z",dueAt:"2026-12-23T09:00:00Z"}),task({status:"CANCELLED",doneAt:null}),task({doneAt:"2026-12-01T09:00:00Z"})],nextAfter:null}]};

test("the kind of a department comes from its name, in English and French",()=>{
 for(const [n,k] of [["Outpatient Pharmacy","pharmacy"],["Blood Bank","blood"],["Hematology Laboratory","laboratory"],["Laboratoire","laboratory"],["Imagerie médicale","imaging"],["Bloc opératoire","theatre"],["Urgences","emergency"],["Maternité","maternity"],["Caisse","money"],["Réception","outpatient"],["Cardiology","care"],["Infection Prevention","care"]])assert.equal(R.kindOf(n),k,n);
 assert.deepEqual(R.lastSevenDays("2027-01-02")[0],"2026-12-27");assert.deepEqual(R.lastSevenDays("x"),[]);
});
test("a figure that is missing or belongs to another ward is absent, never 0",()=>{
 const a={indicators:[{key:"inpatient.admissions",en:"Admissions (first bed)",fr:"Admissions (premier lit)"}],rows:[{indicator:"inpatient.admissions",breakdown:{},value:"40",status:"OBSERVED"},{indicator:"inpatient.admissions",breakdown:{ward:"SURG"},value:"9",status:"OBSERVED"},{indicator:"inpatient.admissions",breakdown:{ward:"MED"},value:null,status:"MISSING"}]};
 const own=n=>R.figuresOf(a,null,["inpatient.admissions"],{dim:"ward",names:[n]});
 assert.deepEqual(own("med"),[]);assert.deepEqual(own("surg"),[{key:"inpatient.admissions",en:"Admissions",fr:"Admissions",today:"9",week:null}]);
 assert.equal(R.figuresOf(a,a,["inpatient.admissions"])[0].week,"40");
});
test("every statistics figure named here is one a service gives",()=>{
 const dir="services/clinical-core/src/main/java/org/medicuria/statistics/",java=["LaboratoryArea","ImagingArea","OutpatientArea","InpatientArea","MaternityArea"].map(f=>dir+f+".java");
 const text=java.map(f=>readFileSync(path.join(root,f),"utf8")).join("\n");
 for(const k of [...Object.values(R.AREAS),...R.OWN_AREAS].filter(x=>["laboratory","imaging","outpatient","inpatient","maternity"].includes(x.area)).flatMap(x=>x.keys))assert.ok(text.includes('"'+k+'"'),k);
});
test("a head without other rights sees the team and the tasks, and nothing is asked that would be refused",async()=>{
 const x=await show(dept("Laboratory","LAB"),{...DENIED,M11:"role"},{...duty,...tasks});
 assert.deepEqual(x.rows[0],[TODAY,"2","0","1","1"]);assert.deepEqual(x.rows[5],["2026-12-20","0","0","—","—"],"a day without an approved roster has no number of open shifts");
 assert.match(x.text,/At work now1/);assert.match(x.text,/Expected, not clocked in1/);assert.match(x.text,/Open now3/);
 assert.deepEqual(x.rows.slice(7),[["Finished","1","2"],["Finished after the due time","0","1"]]);
 assert.doesNotMatch(x.text,/Work done|Work now|Money|complete/);assert.ok(!asked.some(a=>/statistics|\/lab\/|billing/.test(a)));
});
test("a night shift counts on the day it starts only, taken or open, and the page says so in both languages",async()=>{
 // The nurse works from 19:00 on the 24th to 07:00 on the 25th; the service gives that shift on both days, because it touches both.
 const night={...duty,"rosters/shifts":at=>[200,{items:/2026-12-2[45]/.test(at)?[{staffNumber:"N",startsAt:"2026-12-24T19:00:00Z",state:"CLOCKED_IN"}]:[]}],"rosters/r1/check":()=>[200,{cover:[]}],
  "rosters/r1":()=>[200,{shifts:[{startsAt:"2026-12-24T19:00:00Z",staffId:null}]}]};
 let x=await show(dept("Cardiology","CAR"),DENIED,night);
 assert.deepEqual(x.rows.slice(0,3),[[TODAY,"0","0","0","0"],["2026-12-24","1","0","1","0"],["2026-12-23","0","0","0","0"]]);
 assert.match(x.text,/At work now1/,"who still works the night shift is at work now");assert.match(x.text,/counts on the day it starts/);
 lang="fr";x=await show(dept("Cardiologie","CAR"),DENIED,night);lang="en";assert.match(x.text,/compte le jour où elle commence/);
});
test("a refusal is left out; a read that failed is said once; an empty period says so in French",async()=>{
 let x=await show(dept("Cardiology","CAR"),DENIED,{});assert.match(x.text,/There are no figures your job may read/);assert.doesNotMatch(x.text,/could not be read/);
 x=await show(dept("Cardiology","CAR"),DENIED,{...duty,"scope=open":()=>[500,{}]});assert.match(x.text,/could not be read just now/);assert.match(x.text,/The team/);assert.doesNotMatch(x.text,/Tasks/);
 lang="fr";x=await show(dept("Cardiologie","CAR"),DENIED,{"rosters/shifts":()=>[200,{items:[]}],"/rosters?":()=>[200,{items:[]}],"scope=open":()=>[200,{tasks:[],counts:{open:0,overdue:0,unassigned:0}}],"scope=finished":()=>[200,{tasks:[],nextAfter:null}]});lang="en";
 assert.match(x.text,/Aucun planning approuvé/);assert.match(x.text,/Aucune tâche ouverte/);
});
test("the laboratory's own lists and the statistics are shown to a head who may read them, as counts of the whole hospital",async()=>{
 const area={area:"laboratory",indicators:[{key:"laboratory.tests_ordered",en:"Tests ordered",fr:"Analyses demandées"}],rows:[{indicator:"laboratory.tests_ordered",breakdown:{},value:"12",status:"OBSERVED"}]};
 const x=await show(dept("Laboratory","LAB"),{M11:"available"},{"/api/lab/proxy/orders":()=>[200,{orders:[]}],"worklist":()=>[200,{specimens:[]}],"critical/open":()=>[403,{}],"/api/statistics/laboratory":()=>[200,area]});
 assert.deepEqual(x.rows,[["Orders not finished","0"],["Tests ordered","12","12"]]);assert.match(x.text,/whole hospital/);assert.doesNotMatch(x.text,/Critical/);
});
test("takings: both periods, and an amount of unknown decimals is left out",async()=>{
 const c=currency=>({currency,todayMinor:5000,todayDepositsMinor:1000,byDay:[{day:"2026-12-24",amountMinor:2000,depositsMinor:0},{day:TODAY,amountMinor:5000,depositsMinor:1000}]});
 const list=[{code:"XAF",minor_digits:0,status:"ACTIVE"}];
 const x=await show(dept("Cashier","CASH"),{},{"payments/totals":()=>[200,{currencies:[c("XAF"),c("ZZZ")]}],"config/currencies":()=>[200,list]});
 assert.equal(x.rows.length,1);assert.equal(x.rows[0][0],"XAF");assert.equal(x.rows[0][1].replace(/\D/g,""),"6000");assert.equal(x.rows[0][2].replace(/\D/g,""),"8000");
});
test("the tab stands on the page of the head",()=>{
 const s=readFileSync(path.join(root,"apps/web/components/hr/people/MyDepartment.tsx"),"utf8");
 assert.match(s,/\["results",ChartColumn,t\("Results","Résultats"\)\]/);assert.match(s,/tab==="results"\?<DepartmentResults d=\{d\}\/>/);
});
