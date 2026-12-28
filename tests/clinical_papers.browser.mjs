// The papers of the doctors and of the document templates in a real browser (owner, 27 December 2026: "one universal print and print preview that works
// everywhere", "reports are dirty and scattered"). The real components are drawn, their own Print button is pressed, and the sheets of the one preview are read:
// nothing is wider or longer than its sheet, no heading stands alone at a foot, every table has its headings, and the words a paper must never lose are there.
// Pictures go to MEDICURIA_UI_ARTIFACT_DIR/clinical (or are not kept).
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,mkdir,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-clinical-papers-"));
const where=name=>path.dirname(require.resolve(name+"/package.json",{paths:[path.join(root,"apps/web")]}));
const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),entry=path.join(temporary,"entry.tsx"),navigation=path.join(temporary,"navigation.js"),link=path.join(temporary,"link.js");
await writeFile(loader,'const ts=require('+JSON.stringify(require.resolve("typescript"))+');module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;};');
await writeFile(css,'module.exports=function(source){const names={},own=this.resourcePath.endsWith(".module.css");const text=own?source.replace(/\\.([A-Za-z_][\\w-]*)/g,(m,n)=>{names[n]="m_"+n;return "."+names[n];}):source;return "const style=document.createElement(\'style\');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default new Proxy("+JSON.stringify(names)+",{get:(o,k)=>o[k]??String(k)});";};');
await writeFile(navigation,'export const useRouter=()=>({push(){},replace(){},refresh(){},back(){}});export const usePathname=()=>"/";export const useSearchParams=()=>new URLSearchParams(location.search);export const useParams=()=>({});export const notFound=()=>{};export const redirect=()=>{};');
await writeFile(link,'import{createElement}from"react";export default function Link({href,children,prefetch,scroll,replace,...p}){return createElement("a",{href:String(href),...p},children);}');
const at=p=>JSON.stringify(path.join(root,"apps/web",p));
await writeFile(entry,`
import {createRoot} from "react-dom/client";
import {useRef,useEffect} from "react";
import ${at("app/globals.css")};
import {ConsultationDrawers} from ${at("components/consultation/ConsultationDrawers.tsx")};
import {DocumentRenderer} from ${at("app/documents/DocumentRenderer.tsx")};
import PrintablePreview from ${at("app/ui/printables/PrintablePreview.tsx")};
import {LabReport,resultPaper} from ${at("components/dashboards/doctor/drawn/ResultReport.tsx")};
import {ReportSheet,reportPaper} from ${at("components/dashboards/doctor/drawn/ReportSheet.tsx")};
import {printDocument} from ${at("components/print/PrintPreview.tsx")};
import {whenStill} from ${at("components/print/print-page.ts")};
const q=new URLSearchParams(location.search),lang=q.get("lang")==="fr"?"fr":"en",what=q.get("what"),say=(en,fr)=>lang==="fr"?fr:en;
document.documentElement.lang=lang;localStorage.setItem("medicuria-language",lang);
const P="22222222-2222-4222-8222-222222222222",E="33333333-3333-4333-8333-333333333333",names={state:"ready",people:[]};
const patient={patientId:P,encounterId:E,name:"SYNTHETIC Ngo Bassong Marie-Claire",dob:"1992-04-11",age:34,sex:say("Female","Femme"),wardBed:say("Consultation room 2","Salle de consultation 2"),allergies:["Penicillin (!)"],allergyGap:null,
 activeDx:[{code:"B50.9",display:say("Plasmodium falciparum malaria, unspecified","Paludisme à Plasmodium falciparum")},{code:"D50.9",display:say("Iron deficiency anaemia","Anémie ferriprive")}],
 requests:[{what:say("Full blood count","Hémogramme"),indication:say("Fever for three days","Fièvre depuis trois jours"),priority:say("Urgent","Urgente"),at:"27/12/2026 08:10"},{what:say("Chest X-ray","Radiographie du thorax"),indication:"",priority:say("Routine","Normale"),at:"27/12/2026 08:12"}],
 record:{vitals:[{label:say("Temperature","Température"),value:"38.9 °C",at:"08:02"},{label:say("Blood pressure","Tension"),value:"118/76 mmHg",at:"08:02"}],notes:[{title:say("Consultation note","Note de consultation"),status:say("Signed","Signée")}],labs:[{test:say("Malaria smear","Goutte épaisse"),state:say("Released","Rendu"),results:"+++"}],imaging:[],referrals:null,appointments:[{when:"03/01/2027 09:00",status:say("Confirmed","Confirmé"),where:say("General medicine","Médecine générale")}]}};
const note={state:{phase:"none"},current:()=>({phase:"none"}),set(){},flush:async()=>true,sign:async()=>true,resolve:async()=>true,open:async()=>true,another(){}};
const none=()=>{},Consultation=()=><ConsultationDrawers note={note} kind="print" locale={lang} patient={patient} onClose={none} onNoteSaved={none} onDxSaved={none} onRxSaved={none} onLabSaved={none} onImgSaved={none}/>;
const value=(resultId,testCode,analyte,v,unit,low,high,interpretation)=>({resultId,status:"VERIFIED",testCode,analyteCode:analyte,analyteDisplay:analyte,valueNumeric:v,unit,referenceLow:low,referenceHigh:high,interpretation,verifiedAt:"2026-12-27T08:10:00Z",verifiedByName:"SYNTHETIC B. Etame"});
const lab={values:[value("a","FBC","Haemoglobin",6.4,"g/dL",12,16,"CRITICAL_LOW"),value("b","FBC","White cells",11.8,"10^9/L",4,10,"HIGH"),value("c","CRP","C-reactive protein",4,"mg/L",0,5,"NORMAL")],unverified:1,corrected:{},correcting:[],notReported:[],outside:[],report:{reportId:"r",reportVersion:1,resultIds:["a","b"],releasedAt:"2026-12-27T08:30:00Z",releasedByName:"SYNTHETIC B. Etame"},unreleased:["c"],order:{orderId:E,indication:"Fever",samples:[]},critical:[],tests:{FBC:say("Full blood count","Hémogramme"),CRP:"CRP"}};
const list=rows=>({ready:true,complete:true,rows}),many=n=>Array.from({length:n},(_,i)=>i);
const data={now:new Date("2026-12-27T14:30:00Z"),me:P,queue:list(many(6).map(i=>({state:"WAITING",patientId:"W"+i,encounterId:"q"+i,emergency:i===0,priorityCode:i?"P3":"P1",priorityEn:i?"Routine":"Emergency",priorityFr:i?"Normale":"Urgence",reason:say("Fever","Fièvre"),queuedAt:"2026-12-27T1"+(i%4)+":10:00Z"}))),
 wards:list(many(3).map(i=>({patientId:"S"+i,encounterId:"w"+i,startedAt:"2026-12-2"+i+"T10:00:00Z",place:{ward:say("Medicine","Médecine"),bed:"B"+i,assignedAt:null}}))),results:list([{patientId:"W1",procedure:say("Potassium","Potassium"),at:"2026-12-27T09:00:00Z",critical:true,source:"laboratory"}]),
 rx:list(many(28).map(i=>({patientId:"W"+i%6,encounterId:"e",what:"Artemether + lumefantrine 80/480 mg",at:"2026-12-27T09:00:00Z",status:"AUTHORIZED"}))),lab:list([]),img:list([]),blood:list([]),referrals:list([]),follow:{ready:false,complete:false,rows:[]},incidents:list([]),handovers:list([]),tasks:list([]),documents:list([]),drafts:list([]),signedVisits:[],diagnoses:{w0:["Malaria"],w1:["Pneumonia","Anaemia"],w2:[]},totals:{data:{totals:{patientsSeen:18,consultationsSigned:16},rules:{}}}};
const input={data,type:"all",periodWords:say("Day of 27 December 2026","Journée du 27 décembre 2026"),number:"RA-2026-1227",check:"9f8e7d6c5b4a39281706",checkQr:null,figures:[["Patients seen","Patients vus","18"],["Consultations signed","Consultations signées","16"],["Prescriptions","Ordonnances","28"],["Critical results","Résultats critiques","1"],["Average wait (minutes)","Attente moyenne (minutes)","42"]].map(([en,fr,v],i)=>({key:"k"+i,label:say(en,fr),value:v,how:say("Counted from the signed records of the period.","Compté dans les dossiers signés de la période.")}))};
function Report(){const ref=useRef(null);useEffect(()=>whenStill(ref.current,()=>printDocument(reportPaper(ref.current,input,{checkLine:say("Check this report with its number.","Vérifiez ce rapport avec son numéro."),compared:{title:say("Compared with the day before","Comparé à la veille"),head:[say("Measure","Mesure"),say("Before","Avant"),say("Now","Maintenant"),say("Change","Écart")],rows:[[say("Patients seen","Patients vus"),"15","18","+3"],[say("Prescriptions","Ordonnances"),"31","28","−3"]]},charts:[{title:say("Patients seen, by hour","Patients vus, par heure"),points:many(9).map(i=>({label:8+i+" h",value:[2,4,3,1,0,2,3,2,1][i]}))}]},{displayName:"Dr SYNTHETIC C. Mbarga",department:say("General medicine","Médecine générale")},lang),lang)),[]);return <div hidden><ReportSheet input={input} lang={lang} innerRef={ref}/></div>;}
const doc=()=>resultPaper({lang,title:say("Laboratory report","Compte rendu d’analyses"),number:"LAB7K9M3 · 1",date:"27/12/2026 09:30",who:{name:patient.name,sex:"FEMALE",age:34,dob:"1992-04-11",loading:false},patientId:P,facts:[[say("Requested by","Demandé par"),"Dr SYNTHETIC C. Mbarga"],[say("Sample","Prélèvement"),say("Blood","Sang")]],record:{kind:"LAB_RESULT",ref:E,version:1,name:"FBC"},children:<LabReport lang={lang} data={lab} names={names} paper/>});
const What={consultation:Consultation,template:()=><DocumentRenderer template={window.TEMPLATE}/>,printable:()=><PrintablePreview template={window.PRINTABLE}/>,report:Report,result:()=><button data-go="" onClick={()=>printDocument(doc(),lang)}>Print</button>}[what];
createRoot(document.getElementById("root")).render(<What/>);
`);
await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css},{test:/\.m?js$/,resolve:{fullySpecified:false}}]},
 resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),path.join(root,"apps/web/node_modules"),"node_modules"],alias:{react:where("react"),"react-dom":where("react-dom"),"next/navigation":navigation,"next/link":link}},devtool:false,performance:{hints:false}},
 (error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8"),font=await readFile(path.join(root,"apps/web/public/fonts/inter/InterVariable.woff2")),json=async p=>JSON.parse(await readFile(path.join(root,p),"utf8"));
const {resolveTemplate}=await import("../apps/web/app/documents/document-runtime.mjs");
const catalogue=await json("registers/hospital-document-template-catalog-v1.json"),library=await json("registers/hospital-document-field-library.json");
const template=resolveTemplate(catalogue.templates.find(t=>t.id==="P06"),library.fieldGroups),printable=(await json("apps/web/app/ui/printables/catalog-con.json"))[0];
const PAGE='<!doctype html><html><head><meta charset="utf-8"><title>Clinical papers</title></head><body style="margin:0"><div id="root"></div><script>process={env:{NODE_ENV:"development"}};TEMPLATE='+JSON.stringify(template)+';PRINTABLE='+JSON.stringify(printable)+'</script><script src="bundle.js"></script></body></html>';
const PROFILE={configured:true,version:3,timeZone:"Africa/Douala",values:{hospitalName:"Hôpital Synthétique de Démonstration",city:"Douala",address:"Akwa Nord, Douala, Cameroun",phone:"+237 600 00 00 00",defaultLanguage:"en",defaultCurrency:"XAF",dateFormat:"DD/MM/YYYY",timeFormat:"24H"}};
const order=(id,medication,dose,days)=>({orderId:id,encounterId:"33333333-3333-4333-8333-333333333333",status:"AUTHORIZED",version:1,fhir:{medicationReference:{display:medication}},dose,duration:{value:days,unitCode:"DAY"},dispenseQuantity:{value:24,unitCode:"TABLET"},route:{code:"ORAL"},frequency:{code:"BD"},authorizedBy:"doc",versions:[{status:"AUTHORIZED",version:1,recordedAt:"2026-12-27T08:20:00Z"}]});
const ORDERS=[order("o1","Artemether + lumefantrine 80/480 mg",{value:1,unitCode:"TABLET"},3),order("o2","Paracetamol 500 mg",{value:2,unitCode:"TABLET"},5),order("o3","Ferrous sulphate 200 mg with folic acid 0.4 mg",{value:1,unitCode:"TABLET"},30)];
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const shots=process.env.MEDICURIA_UI_ARTIFACT_DIR?path.join(process.env.MEDICURIA_UI_ARTIFACT_DIR,"clinical"):null;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;},is=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
try{
 const context=await browser.newContext({viewport:{width:1100,height:1200}}),errors=[];
 const answer=(r,body,status=200)=>r.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});
 await context.route("https://hospital.fixture/**",r=>{
  const p=new URL(r.request().url()).pathname;
  if(p.endsWith("bundle.js"))return r.fulfill({contentType:"text/javascript",body:bundle});
  if(p.endsWith(".woff2"))return r.fulfill({contentType:"font/woff2",body:font});
  if(p.includes("/facility-profile"))return answer(r,PROFILE);
  if(p.includes("patientOrders")||p.includes("/patients/")&&p.endsWith("/orders"))return answer(r,{items:ORDERS});
  const one=ORDERS.find(o=>p.endsWith("/"+o.orderId));if(one)return answer(r,one);
  if(p.endsWith("/print-releases"))return answer(r,{releaseId:"r",copyNumber:1,printKind:"ORIGINAL",verificationCode:"K7Q2-M4XB",verificationPath:"/verify/K7Q2-M4XB",printedAt:"2026-12-27T09:00:00Z"});
  return p.startsWith("/api/")?answer(r,{},404):r.fulfill({contentType:"text/html",body:PAGE});
 });
 const papers=[["prescription","consultation","rx"],["summary","consultation","summary"],["test-request","consultation","lab"],["result","result",""],["report","report",""],["template","template",""],["consent-form","printable",""]];
 const must=[["prescription",["Artemether","Paracetamol","Ferrous","Penicillin"]],["summary",["B50.9","Artemether","38.9"]],["test-request",["27/12/2026 08:10"]],["result",["6.4","11.8","LAB7K9M3"]],["report",["RA-2026-1227","9f8e7d6c5b4a3928"]],["template",["NOT VALID","NON VALIDE"]],["consent-form",["NOT VALID","NON VALIDE"]]];
 for(const lang of ["en","fr"])for(const [name,what,kind] of papers){
  const page=await context.newPage();page.on("pageerror",e=>errors.push(name+" "+e));
  await page.goto(`https://hospital.fixture/?what=${what}&lang=${lang}`);
  if(what==="consultation"){if(kind!=="summary")await page.locator(".cvw-form select").selectOption(kind);await page.waitForFunction(()=>!document.querySelector(".cvw-drawer-foot .cvw-primary")?.disabled,undefined,{timeout:15000});await page.locator(".cvw-drawer-foot .cvw-primary").evaluate(e=>e.click());}
  else if(what!=="report")await page.locator("[data-go],button.button-primary").first().evaluate(e=>e.click());
  const sheet=page.frameLocator("dialog iframe").locator(".mp-root");
  await sheet.locator(".mp-page").first().waitFor({timeout:15000});await page.waitForTimeout(400);
  const f=await sheet.evaluate(r=>({text:r.textContent,pages:[...r.querySelectorAll(".mp-page")].map(p=>{const zoom=p.getBoundingClientRect().width/p.offsetWidth,edge=p.getBoundingClientRect(),foot=p.querySelector(".mp-foot").getBoundingClientRect(),body=p.querySelector(".mp-body"),last=body.lastElementChild?.getBoundingClientRect();
   return {room:last?(foot.top-last.bottom)/zoom:0,out:[...p.querySelectorAll(".mp-body *")].filter(x=>{const b=x.getBoundingClientRect();return b.width>0&&(b.right>edge.right+1||b.left<edge.left-1);}).length,
    lonely:body.lastElementChild?.querySelector(":scope>h2.mp-h:only-child")?body.lastElementChild.textContent:"",heads:[...p.querySelectorAll(".mp-body table.mp-t:not(.mp-kv)")].every(t=>t.tHead&&t.tHead.rows.length>0)};})}));
  if(shots){const all=sheet.locator(".mp-page");for(let i=0;i<Math.min(await all.count(),4);i++)await all.nth(i).screenshot({path:path.join(shots,`${name}-${lang}-${i+1}.png`)});}
  for(const [i,p] of f.pages.entries()){ok(p.room>=-.6,`${name} ${lang}: sheet ${i+1} ends above its footer (${p.room})`);is(p.out,0,`${name} ${lang}: something stands outside sheet ${i+1}`);is(p.lonely,"",`${name} ${lang}: a heading stands alone`);ok(p.heads,`${name} ${lang}: table headings`);}
  for(const w of must.find(x=>x[0]===name)[1])ok(f.text.includes(w),`${name} ${lang}: "${w}" is on the paper`);
  ok(!/undefined|\[object|NaN/.test(f.text),`${name} ${lang}: no raw value`);
  await page.close();
 }
 is(errors,[],"no error on the page");
 console.log("clinical papers: "+checks+" checks passed");
}finally{await browser.close();await rm(temporary,{recursive:true,force:true});}
