// The address of a verified radiology report or a released laboratory report shows and prints the real report, never a preview form; and the imaging rules
// are read only for a job that may not save them. No browser, no service: the real components, with synthetic answers.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const web=createRequire(path.join(root,"apps/web/package.json")),ts=web("typescript"),React=web("react"),{renderToStaticMarkup}=web("react-dom/server");
const read=p=>readFileSync(path.join(root,"apps/web",p),"utf8").replace(/\r\n/g,"\n"),files=new Map();
/** Loads a file of the web app with its own imports. */
function loadFile(file){
 if(files.has(file))return files.get(file).exports;
 const mod={exports:{}};files.set(file,mod);
 if(file.endsWith(".json"))return mod.exports=JSON.parse(readFileSync(file,"utf8"));
 const js=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",js)(name=>{
  if(name.endsWith(".css"))return new Proxy({},{get:(_,k)=>k==="__esModule"?false:String(k)});
  if(!name.startsWith("."))return web(name);
  const base=path.resolve(path.dirname(file),name);
  for(const end of ["",".ts",".tsx",".mjs","/index.ts","/index.tsx"])if(existsSync(base+end)&&/\.\w+$/.test(base+end))return loadFile(base+end);
  throw new Error("not found: "+name+" from "+file);
 },mod,mod.exports);
 return mod.exports;
}
const use=p=>loadFile(path.join(root,"apps/web",p)),h=React.createElement;
const REQ="33333333-3333-4333-8333-333333333333",PAT="22222222-2222-4222-8222-222222222222",DOC="44444444-4444-4444-8444-444444444444";
const names={state:"ok",people:[{practitionerId:DOC,displayName:"Dr SYNTHETIC A. Fouda"}]};
const img={request:{requestId:REQ,patientId:PAT,modalityCode:"XR",procedureDisplay:"Chest X-ray",accessionNumber:"XR-0001",requesterId:DOC,priority:"ROUTINE",createdAt:"2026-12-26T08:00:00Z",indication:"Cough"},
 study:{status:"VERIFIED",versionNo:1,authorId:DOC,verifiedBy:DOC,verifiedAt:"2026-12-26T10:00:00Z",findings:"Clear lungs",impression:"Normal"},older:[],newer:false,alerts:[]};

test("a verified radiology report becomes a real paper: words, names and its own record, no preview mark, no long id",()=>{
 const {ImagingReport,paperHead,resultPaper}=use("components/dashboards/doctor/drawn/ResultReport.tsx"),markup=[];
 for(const lang of ["en","fr"]){
  const head=paperHead(lang,null,img,names),body=renderToStaticMarkup(h(ImagingReport,{lang,data:img,names}));
  const said=JSON.stringify(head)+body;markup.push(head.title);
  for(const word of ["Chest X-ray","XR-0001","Dr SYNTHETIC A. Fouda","Clear lungs","Normal"])assert.ok(said.includes(word),word);
  assert.doesNotMatch(said,/PREVIEW|APERÇU|NOT VALID|No connected source|UTC|[a-f0-9]{8}-[a-f0-9]{4}-/i);
 }
 assert.deepEqual(markup,["Radiology report","Compte rendu de radiologie"]);
 assert.equal(typeof resultPaper,"function");
});
test("the two report addresses open that paper; every refusal keeps its reason",()=>{
 const page=read("app/workforce/printables/[code]/page.tsx"),own=read("components/print-bound/ResultPaperPage.tsx");
 assert.match(page,/if\(code==="P04"\|\|code==="P05"\)return <ResultPaperPage /);
 assert.match(own,/printDocument\(paper\(next\),lang\)/,"read again before it is printed");assert.match(own,/<PagePaper make=/);assert.doesNotMatch(own,/window\.print\(|proofPaper|ribbon/);
 assert.match(own,/img==="none"\)return \{k:"refused",reason:"noReport"\}/);assert.match(own,/lab\.report\?\{k:"ready"/);assert.match(own,/await load\(code,ref/);
 const html=renderToStaticMarkup(h(use("components/print-bound/ResultPaperPage.tsx").ResultPaperPage,{code:"P05",reference:REQ}));
 assert.match(html,/role="status"/);assert.doesNotMatch(html,/<button/,"nothing to print before the report was read");
});
test("the other bound forms write their times in the hospital's time zone and staff by name",()=>{
 const {present}=use("lib/print-bound/bindings.ts");
 const d=present("P14",{unit:{unitRef:"U1",reservation:{issuedAt:"2026-12-26T10:00:00Z"}},events:[{recordedAt:"2026-12-26T10:30:00Z",kind:"START"}],patient:{gap:"noSource"}},"en","Africa/Douala");
 assert.deepEqual(d.fields.transfusion_3,{value:"2026-12-26 11:00 Africa/Douala"});assert.deepEqual(d.fields.transfusion_4,{value:"2026-12-26 11:30 Africa/Douala / START"});
 const doc=read("components/print-bound/BoundDocument.tsx");
 assert.equal(doc.match(/present\(code,[^)]*,lang,zone\)/g).length,2);assert.match(doc,/colleague\(staff,id\)\?\.displayName\?\?id/);
});
test("imaging rules: the words tick their box; without the right the same values are read with the reason and no Save",()=>{
 const {SettingsForm}=use("components/imaging-drawn/ImagingDrawnForms.tsx"),{ViewerAccess}=use("lib/app-shell/viewer-access.ts"),t=new Proxy({},{get:(_,k)=>String(k)});
 const initial={ackMinutes:30,escalateToRoleCode:null,vettingRequired:true,riskyScreeningSecondPerson:false,onlyOrderingDoctorAcknowledges:false,paymentBeforeScan:true,sonographerPreliminaryReports:true,scanAfterArrival:true,arrivalQuestionsRequired:false,machineRequired:false};
 const form=(status,lang="en")=>renderToStaticMarkup(h(ViewerAccess.Provider,{value:{"set.imaging:config-approve":status}},h(SettingsForm,{initial,lang,t,onDone(){}})));
 const may=form("available"),reads=form("role"),fr=form("role","fr");
 assert.equal(may.match(/<label[^>]*><input type="checkbox"/g).length,8);
 assert.match(may,/type="submit"/);assert.doesNotMatch(may,/<fieldset[^>]*disabled/);assert.doesNotMatch(may,/Your job reads/);
 assert.match(reads,/<fieldset[^>]*disabled/);assert.doesNotMatch(reads,/type="submit"/);assert.match(reads,/Your job reads these rules/);assert.match(fr,/Votre poste lit ces règles/);
 assert.equal(reads.match(/<input type="checkbox"/g).length,8,"every rule is still shown");
 assert.match(form("check"),/type="submit"/,"an unknown right is left to the service");
});

test("the patient record names each laboratory request and who asked for it, from the names the service sends",()=>{
 const {parseLabOrders}=use("components/encounters/record-data.ts"),row={orderId:REQ,encounterId:PAT,status:"VERIFIED",orderingClinicianId:DOC,requestedAt:"2026-12-27T22:05:00Z"};
 const [named,coded,odd,none]=parseLabOrders({orders:[{...row,testCodes:["GLU","CREA"],testNames:["Blood glucose","Creatinine"]},{...row,testCodes:["GLU"]},{...row,testCodes:["GLU","CREA"],testNames:["Blood glucose"]},row]});
 assert.equal(named.tests,"Blood glucose, Creatinine");assert.equal(named.by,DOC);
 // Names that do not match the codes are not used: a wrong name would be worse than a code.
 assert.ok(coded.tests!=="—"&&!/undefined/.test(coded.tests));assert.doesNotMatch(odd.tests,/Blood glucose/);assert.equal(none.tests,"—");
});
