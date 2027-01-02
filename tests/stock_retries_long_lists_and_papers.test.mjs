// Stock office, pharmacy papers and the ward home: a retry repeats the same command, a long list says what was searched, a paper carries no invented
// number, and every ward is read. The real components are drawn in jsdom; only the network is replaced. Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const web=createRequire(path.join(root,"apps/web/package.json")),ts=web("typescript");
const read=p=>readFileSync(path.join(root,p),"utf8").replace(/\r\n/g,"\n");
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const classes=new Proxy({},{get:(_,k)=>k==="__esModule"?false:String(k)});
/** Loads a file of the web app with its own imports; `stubs` replace a module by the end of its name. */
function loader(stubs={}){
 const files=new Map();
 const load=file=>{
  if(files.has(file))return files.get(file).exports;
  const mod={exports:{}};files.set(file,mod);
  if(file.endsWith(".json")){mod.exports=JSON.parse(readFileSync(file,"utf8"));return mod.exports;}
  const js=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function("require","module","exports",js)(name=>{
   if(name.endsWith(".css"))return classes;
   for(const [end,value] of Object.entries(stubs))if(name===end||name.endsWith("/"+end))return value;
   if(!name.startsWith("."))return web(name);
   const base=path.resolve(path.dirname(file),name);
   for(const end of ["",".ts",".tsx",".mjs","/index.ts","/index.tsx"])if(existsSync(base+end)&&/\.\w+$/.test(base+end))return load(base+end);
   throw new Error("not found: "+name+" from "+file);
  },mod,mod.exports);
  return mod.exports;
 };
 return p=>load(path.join(root,p));
}
const link={"next/link":{__esModule:true,default:({children})=>children}};
/** Draws one component with a replaced network. */
async function draw(file,name,props,fetcher,stubs=link){
 const {JSDOM}=createRequire(path.join(root,"package.json"))("jsdom");
 const dom=new JSDOM("<!doctype html><html lang='en'><body><div id='app'></div></body></html>",{url:"https://web.hospital.test/workforce",pretendToBeVisual:true}),w=dom.window;
 w.matchMedia??=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 const put={window:w,document:w.document,navigator:w.navigator,requestAnimationFrame:w.requestAnimationFrame.bind(w),IS_REACT_ACT_ENVIRONMENT:true,HTMLElement:w.HTMLElement,localStorage:w.localStorage,sessionStorage:w.sessionStorage,CustomEvent:w.CustomEvent,Event:w.Event,fetch:fetcher};
 const old={};for(const [k,v] of Object.entries(put)){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}
 const React=web("react"),{createRoot}=web("react-dom/client"),Component=loader(stubs)(file)[name],app=createRoot(w.document.getElementById("app"));
 const act=f=>React.act(async()=>{await f();await tick(20);});
 await act(()=>app.render(React.createElement(Component,props)));
 return {w,act,text:()=>w.document.body.textContent,
  type:(field,value)=>act(()=>{const e=w.document.querySelector(`[name="${field}"]`);assert.ok(e,field);Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,value);e.dispatchEvent(new w.Event("input",{bubbles:true}));e.dispatchEvent(new w.Event("change",{bubbles:true}));}),
  press:(label,last=false)=>act(()=>{const all=[...w.document.querySelectorAll("button")].filter(x=>x.textContent.trim()===label),b=last?all.at(-1):all[0];assert.ok(b,"button "+label);assert.equal(b.disabled,false,label+" can be pressed");b.click();}),
  close:async()=>{await act(()=>app.unmount());for(const k of Object.keys(put))old[k]?Object.defineProperty(globalThis,k,old[k]):delete globalThis[k];w.close();}};
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const OFFICE="apps/web/components/stock-office/",uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");

test("a stock command is repeated exactly after a lost, 5xx or unreadable answer, and is new after a definite one",async()=>{
 const sent=[],old=globalThis.fetch;
 const answers=[()=>{throw new TypeError("lost");},()=>json({error:"operations_unavailable"},503),()=>new Response("<html>",{status:201}),()=>json({donationId:"d"},201),()=>json({error:"invalid_donation"},422),()=>json({},201)];
 globalThis.fetch=async(_u,o)=>{sent.push(o.body);return answers.shift()();};
 try{
  const {commandOnce}=loader()("apps/web/lib/operations/command-once.ts");let n=0;
  const press=quantity=>commandOnce("M22/stores/office/donations",{donor:"Donor",quantity,commandId:"c"+(++n)});
  await assert.rejects(press(1));await assert.rejects(press(1));await assert.rejects(press(1));await press(1);
  assert.equal(new Set(sent.slice(0,4)).size,1,"same id and same body");
  await assert.rejects(press(1));await press(1);
  assert.deepEqual(sent.map(x=>JSON.parse(x).commandId),["c1","c1","c1","c1","c5","c6"]);
 }finally{globalThis.fetch=old;}
});
test("new requisition: the retry repeats the command, also after the form was closed; a changed form is another command",async()=>{
 const sent=[],answers=[()=>{throw new TypeError("lost");},()=>json({error:"x"},502),()=>json({error:"x"},500),()=>json({id:"r"},201)];
 const p=await draw(OFFICE+"StockStepActions.tsx","StockStepButton",{page:"purchase-requisitions",en:"New requisition",frw:"Nouvelle demande",lang:"en"},async(u,o)=>{if(o?.method!=="POST")return json({},404);sent.push(JSON.parse(o.body));return answers.shift()();});
 const fill=async title=>{await p.type("title",title);await p.type("costCentre","CC");await p.type("currency","XAF");};
 try{
  await p.press("New requisition");await fill("Gloves");await p.press("Save");await p.press("Save");
  assert.deepEqual(sent[1],sent[0]);
  await p.press("Close",true);await p.press("New requisition");await fill("Masks");await p.press("Save");
  assert.notEqual(sent[2].commandId,sent[0].commandId);
  await fill("Gloves");await p.press("Save");assert.deepEqual(sent[3],sent[0]);
 }finally{await p.close();}
});
test("create requisition for all: after a lost answer the same button sends the same command",async()=>{
 const sent=[],answers=[()=>{throw new TypeError("lost");},()=>json({requisitions:[{}]},201)];
 const p=await draw(OFFICE+"StockStepActions.tsx","StockStepButton",{page:"reorder",en:"Create requisition for all",frw:"Créer",lang:"en"},async(u,o)=>{if(o?.method!=="POST")return json({groups:[{}],skipped:[]});sent.push(JSON.parse(o.body));return answers.shift()();});
 try{
  await p.press("Create requisition for all");await p.press("Create");await p.press("Create");
  assert.equal(sent.length,2);assert.deepEqual(sent[1],sent[0]);assert.match(p.text(),/1 draft requisition/);
 }finally{await p.close();}
});
test("every stock form, page action and reorder suggestion sends through the kept command",()=>{
 assert.match(read(OFFICE+"StockDrawnPages.tsx"),/async function post\(path: string, body: Row\) \{ return commandOnce<Row>\(path, body\); \}/);
 assert.match(read(OFFICE+"StockDetailPages.tsx"),/async function post\(path: string, body: Row\) \{ return commandOnce<Row>\(path, body\); \}/);
 for(const f of ["StockStepActions.tsx","StockLivePages.tsx"])assert.doesNotMatch(read(OFFICE+f),/\bcall(<[^(]*>)?\([^;]*commandId:uuidV4\(\)/,f);
});
test("a loan or complaint outside the 100 rows the service gives is said to be not searched, never missing",async()=>{
 for(const [name,prop,key,list] of [["LoanDetail","loanId","loanId","loans"],["ComplaintDetail","complaintId","complaintId","complaints"]])for(const [rows,lang,words] of [[100,"en",/only the first 100 of the list were searched/],[100,"fr",/seuls les 100 premiers de la liste ont été cherchés/],[99,"en",/could not be read/]]){
  const p=await draw(OFFICE+"StockDetailPages.tsx",name,{[prop]:uid(999)},async u=>String(u).includes("office/"+list)?json(Array.from({length:rows},(_,i)=>({[key]:uid(i)}))):json({},404),{...link,"app-shell/lang-sync":{useShellLanguage:()=>[lang]}});
  try{assert.match(p.text(),words,name+" "+rows+" "+lang);}finally{await p.close();}
 }
});
test("a pharmacy paper shows its real reference or none",()=>{
 const {docReference,docRecord}=loader()("apps/web/components/pharmacy/drawn/prints-data.ts");
 const base={med:String,person:String,today:"2026-12-24"},batch={batchId:uid(1),batchNo:"LOT-7"},count={countId:"abcdef12-0000-4000-8000-000000000001"};
 assert.equal(docReference("shelf",{...base,batch}),"LOT-7");assert.equal(docReference("calllist",{...base,batch}),"LOT-7");
 assert.equal(docReference("countsheet",{...base,count}),"ABCDEF12");assert.equal(docReference("daily",base),"");assert.equal(docReference("daily",{...base,batch}),"");
 assert.equal(docRecord("shelf",{...base,batch}),uid(1));assert.equal(docRecord("variance",{...base,count}),count.countId);
 assert.equal(docRecord("label",{...base,dispense:{dispenseId:uid(2)}}),uid(2));assert.equal(docRecord("daily",base),"PH-R1-20261224");
 const s=read("apps/web/components/pharmacy/drawn/prints.tsx");assert.doesNotMatch(s,/padStart|\bnum\b/);
});
test("only a second print of the same paper says DUPLICATA: another patient's label or slip, or another period, is another paper",async()=>{
 const P="apps/web/components/pharmacy/drawn/",{docRecord}=loader()(P+"prints-data.ts"),base={med:String,person:()=>"Synthetic Name",today:"2026-12-24"};
 const rx=n=>({orderRef:uid(n),patientLine:"Synthetic Name",prescriber:"",allergy:"",items:[]});
 assert.equal(docRecord("slip",{...base,rx:rx(1)}),uid(1));assert.equal(docRecord("rxsheet",{...base,rx:rx(2)}),uid(2));
 assert.equal(docRecord("label",{...base,dispenses:[{dispenseId:uid(3),status:"HANDED_OVER"}]}),uid(3),"the hand-over the label is drawn from");
 assert.equal(docRecord("drugsheet",{...base,drug:{code:"AMOX500",name:"Amoxicillin"}}),"AMOX500");
 assert.equal(docRecord("controlled",{...base,register:{from:"2026-12-01",to:"2026-12-24"}}),"PH-R3-20261224-2026-12-01-2026-12-24");
 assert.notEqual(docRecord("daily",{...base,summary:{from:"2026-12-17"}}),docRecord("daily",{...base,summary:{from:"2026-12-24"}}));
 assert.notEqual(docRecord("moves",{...base,drug:{code:"AMOX500",name:"Amoxicillin"}}),docRecord("moves",base),"the movements of one medicine");
 assert.doesNotMatch(docRecord("slip",{...base,rx:{...rx(1),orderRef:""}}),/Synthetic/,"never a name");
 const seen=[],React=web("react");
 // The one print preview (components/print) is drawn by its own browser test; here it stands for "print this paper".
 const PrintPreview=({doc,onPrinted})=>React.createElement("section",null,doc.mark??"",React.createElement("button",{type:"button",onClick:()=>{seen.push(/DUPLICATA/.test(doc.mark??""));onPrinted?.(null);}},"Print"));
 const real=loader({...link,"print/PrintPreview":{PrintPreview}})(P+"prints.tsx");// one copy of the module for all three previews, as in one session
 const p=await draw("wrap","Papers",{},async()=>json({},404),{});
 async function draw(_f,_n,_p,fetcher){
  const {JSDOM}=createRequire(path.join(root,"package.json"))("jsdom");
  const w=new JSDOM("<!doctype html><html><body><div id='app'></div></body></html>",{url:"https://web.hospital.test/workforce",pretendToBeVisual:true}).window;
  w.print=()=>{seen.push(/DUPLICATA/.test(w.document.body.textContent));w.dispatchEvent(new w.Event("afterprint"));};
  const put={window:w,document:w.document,navigator:w.navigator,requestAnimationFrame:w.requestAnimationFrame.bind(w),IS_REACT_ACT_ENVIRONMENT:true,HTMLElement:w.HTMLElement,localStorage:w.localStorage,sessionStorage:w.sessionStorage,CustomEvent:w.CustomEvent,Event:w.Event,fetch:fetcher},old={};
  for(const [k,v] of Object.entries(put)){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}
  const React=web("react"),app=web("react-dom/client").createRoot(w.document.getElementById("app")),act=(f,ms=20)=>React.act(async()=>{await f();await tick(ms);});
  return {show:data=>act(()=>app.render(React.createElement(real.DocPreview,{key:JSON.stringify(data),docId:"slip",lang:"en",data:{...base,...data},onClose(){}}))),
   print:()=>act(()=>[...w.document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Print").click(),400),text:()=>w.document.body.textContent,
   close:async()=>{await act(()=>app.unmount());for(const k of Object.keys(put))old[k]?Object.defineProperty(globalThis,k,old[k]):delete globalThis[k];w.close();}};
 }
 try{
  await p.show({rx:rx(1)});await p.print();await p.print();
  await p.show({rx:rx(2)});assert.doesNotMatch(p.text(),/DUPLICATA/,"another prescription");await p.print();
  await p.show({rx:rx(1)});assert.match(p.text(),/DUPLICATA/);
  assert.deepEqual(seen,[false,true,false],"the first paper carries no mark, the second does");
 }finally{await p.close();}
});
test("the ward home reads every ward, six at a time",async()=>{
 const {readBoards}=loader()("apps/web/lib/beds/read-boards.ts");let now=0,most=0;
 const got=await readBoards(Array.from({length:20},(_,i)=>String(i)),async id=>{most=Math.max(most,++now);await tick(2);now--;return {ok:true,data:{beds:[id]}};});
 assert.equal(got.length,20);assert.ok(got.every((b,i)=>b[0]===String(i)));assert.equal(most,6);
 const s=read("apps/web/components/wards-maternity/WardsHome.tsx");
 assert.doesNotMatch(s,/ws\.slice\(/);assert.match(s,/boards=await readBoards\(ws\.map\(x=>x\.wardId\)/);
});
test("papers write quantities, places and dates as people read them, in both languages",()=>{
 const {docTable}=loader()("apps/web/components/pharmacy/drawn/prints-data.ts");
 const d={today:"2026-12-25",soonDays:90,med:()=>"AMOXICILLIN 500MG TABS",person:()=>"Test Patient",stock:[{productCode:"A",batchNo:"B1",locationCode:"MAIN_SHELVES",available:"94.0000",reserved:"0.0000",onHand:"94.0000",unit:"TABLET",status:"ACTIVE",expiryDate:"2027-02-28"}]};
 const restock=docTable("restock",d).rows[0];
 assert.equal(restock[2],"Rayons principaux · Main shelves");assert.equal(restock[3],"94");assert.equal(restock[5],"28/02/2027");
 assert.equal(docTable("expiry",d).rows[0][4],"94 comprimés · tablets");
 assert.equal(docTable("partial",{...d,summary:{partials:[{productCode:"A",given:"4.0000",ordered:"9.0000",unit:"UNIT"}]}}).rows[0][2],"4 / 9 unités · units");
});
test("the controlled register names who received a delivery and who approved it, never one person twice",()=>{
 const {docTable}=loader()("apps/web/components/pharmacy/drawn/prints-data.ts");
 const d={today:"2026-12-25",soonDays:90,med:()=>"DIAZEPAM",person:()=>"Test Patient",staff:id=>({t:"Technician",p:"Pharmacist"})[id],clock:v=>v,register:{from:"2026-12-01",to:"2026-12-25",medicines:[{productCode:"D",unit:"UNIT",opening:"0",closing:"35",lines:[
  {batchNo:"B1",at:"2026-12-25",entryType:"RECEIPT",change:"40",actorId:"p",proposedBy:"t",decidedBy:"p",balance:"40"},
  {batchNo:"B1",at:"2026-12-25",entryType:"DISPENSE",patientRef:"x",change:"-5",actorId:"p",witnessId:"t",balance:"35"}]}]}};
 const rows=docTable("controlled",d).rows;
 // By, approved by, witness: three columns. Who approved a delivery is never printed as its witness.
 assert.deepEqual(rows[1].slice(4,7),["Technician","Pharmacist","Témoin non enregistré · Witness not recorded"]);assert.deepEqual(rows[2].slice(4,7),["Pharmacist","—","Technician"]);
});
test("a count of one medicine is named by the medicine, a shelf by its name, in the language of the reader",()=>{
 const P="apps/web/components/pharmacy/",{countScope}=loader()(P+"drawn/prints-data.ts"),code="90C362D8-C6C0-4145-8EC6-701A99553E88",med=c=>c===code?"DOLIPRANE":String(c);
 assert.equal(countScope({productCode:code,scopeLabel:code},med,"en"),"DOLIPRANE");
 assert.equal(countScope({productCode:code,scopeLabel:"Shelf: MAIN_SHELVES · "+code},med,"fr"),"Rayon : Rayons principaux · DOLIPRANE");
 assert.equal(countScope({productCode:null,scopeLabel:"All stock"},med,"fr"),"Tout le stock");
 assert.equal(countScope({productCode:null,scopeLabel:"Group: Antibiotics"},med,"fr"),"Groupe : Antibiotics");
 assert.equal(countScope({productCode:null,scopeLabel:"All stock"},med),"Tout le stock · All stock","a paper is in both languages");
 for(const f of ["PharmacyStockPages.tsx","drawn/PharmacyDrawnPages.tsx"])assert.doesNotMatch(read(P+f),/scopeLabel/,f);
});
test("the approval queue says the reason and the department in words, and keeps what the hospital wrote",async()=>{
 const item=(kind,n,more)=>({kind,id:uid(n),reference:"R-"+n,askedBy:uid(90),since:"2026-12-26T08:00:00Z",...more});
 const items=[item("ADJUSTMENT",1,{what:"Gants",reason:"DAMAGED"}),item("ADJUSTMENT",2,{what:"Gants",reason:"LOST"}),item("ADJUSTMENT",3,{what:"Gants",reason:"LEAK"}),
  item("DISPOSAL",4,{what:"Gants",reason:"Carton MOUILLE par la pluie"}),item("REQUEST",5,{what:"SYNDEMO",lines:2}),item("COUNT",6,{what:"Gants",reason:"PENDING"})];
 const own=[{code:"LEAK",en:"Leak",fr:"Fuite"},{code:"LOST",en:"Lost",fr:"Perdu"}];
 const p=await draw("apps/web/components/stores/StockApprovalQueue.tsx","StockApprovalQueue",{},async u=>{u=String(u);
  return u.includes("office/approvals")?json({items}):u.includes("M22/facility-settings")?json({settings:[{key:"adjustment_reasons",version:2,value:own}]}):json({},404);},
  {...link,"app-shell/lang-sync":{useShellLanguage:()=>["fr"]},"stock-requests/shared":{useDates:()=>({when:String}),useStockText:()=>({lang:"fr",t:{of:(a,b)=>a+"/"+b}})},"stock-office/StockShell":{StockShell:({children})=>children},
   "lib/stock-requests/api":{getUnitDirectory:async()=>[{unitCode:"SYNDEMO",en:"Clinical services",fr:"Services cliniques"}],getRequestUnits:async()=>[]}});
 try{const t=p.text();for(const w of ["Endommagé","Perdu","Fuite","Carton MOUILLE par la pluie","Services cliniques","En attente"])assert.ok(t.includes(w),w+" in "+t);
  assert.doesNotMatch(t,/DAMAGED|LOST|LEAK|SYNDEMO|PENDING/);
 }finally{await p.close();}
});
test("the reasons of a stock count are words on the pharmacy's movements, in both languages",()=>{
 const {stateLabel}=loader()("apps/web/lib/clinical/server-message.ts"),{COUNT_REASON_FALLBACK}=loader()("apps/web/lib/pharmacy/settings.ts");
 for(const [code,en,fr] of COUNT_REASON_FALLBACK.filter(r=>r[0]!=="DAMAGED"))assert.deepEqual([stateLabel(code,"en"),stateLabel(code,"fr")],[en,fr],code);
 for(const f of ["PharmacyStockPages.tsx","PharmacyDetailPages.tsx"])assert.doesNotMatch(read("apps/web/components/pharmacy/"+f),/s\(m\.reasonCode\)\|\|/,f);
});
test("the temperature log prints the hour of each reading and invents no number; the list of inpatients prints states in words",()=>{
 const stock=read("apps/web/components/stock-office/StockDetailPages.tsx"),ward=read("apps/web/components/wards-maternity/WardDialogs.tsx");
 assert.match(stock,/readings\.map\(r => \[str\(r\.recordedAt\) \? momentOf\(r\.recordedAt\)/);
 assert.match(stock,/kind === "TEMPERATURE_LOG" \? "" : docRef/);
 assert.match(ward,/stateLabel\(x\.status,l\)/);assert.doesNotMatch(ward,/"—",x\.status\]/);
 const {stateLabel}=loader()("apps/web/lib/clinical/server-message.ts");
 assert.deepEqual([stateLabel("IN_SERVICE","en"),stateLabel("IN_SERVICE","fr")],["In service","En service"]);
});
