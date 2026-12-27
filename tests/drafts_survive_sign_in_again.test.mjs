// Shared computers (23 December 2026): a sign-in that ends while somebody writes loses nothing. The same person signs in again and the same text and
// the same command go on; another person never sees or sends it, and signing out forgets it. A late answer never puts one patient's data on another.
import test,{afterEach} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce"});
for(const k of ["window","document","HTMLElement","Element","Node","Event","MouseEvent","HTMLInputElement","HTMLDialogElement"])globalThis[k]=dom.window[k]??dom.window;
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.Element.prototype.scrollTo=function(){};
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){},refresh(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>h("a",p,children)};
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
const id=(kind,n)=>`${String(n).repeat(8)}-0000-4000-8000-00000000000${kind}`;
const A={patient:id(1,1),stay:id(2,1)},B={patient:id(1,2),stay:id(2,2)};
/** The service: `held` answers wait until they are let go, so the order of the answers is chosen by the test. */
let answer=()=>null;const held=[];
globalThis.fetch=async(url,init)=>{
 const r=answer(String(url),init);const reply=()=>new Response(JSON.stringify(r?.body??{error:"not_found"}),{status:r?.status??(r?200:404),headers:{"content-type":"application/json"}});
 if(r?.hold)return new Promise(done=>held.push(()=>done(reply())));
 return reply();
};
const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,20));});
const letGo=async()=>{await act(async()=>{held.splice(0).forEach(f=>f());});await settle();};
/** Every page is closed after its test, also after a failed one: an open page keeps its timers running. */
const openPages=new Set();
afterEach(async()=>{for(const p of [...openPages])await p.close();});
async function mount(node){
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 await act(async()=>page.render(node));await settle();
 const it={host,show:async n=>{await act(async()=>page.render(n));await settle();},close:async()=>{if(!openPages.delete(it))return;await act(async()=>page.unmount());host.remove();}};
 openPages.add(it);return it;
}
const press=async el=>{assert.ok(el,"the button is there");await act(async()=>el.click());await settle();};

const ME="11111111-1111-4111-8111-111111111111",OTHER="22222222-2222-4222-8222-222222222222";
let signedIn=ME;
Object.defineProperty(dom.window.document,"visibilityState",{value:"visible",configurable:true});globalThis.CustomEvent=dom.window.CustomEvent;globalThis.HTMLAnchorElement=dom.window.HTMLAnchorElement;
const signIn=(who,mark)=>{signedIn=who;document.cookie="__Host-synq_ops_csrf="+mark+"; Path=/; Secure";};
const session=url=>url.includes("/auth/screen-lock")?{body:signedIn?{state:"active",person:signedIn,tag:"t",expiresIn:900}:{state:"ended"}}:null;
const typeIn=async(el,value)=>{assert.ok(el,"the field is there");await act(async()=>{const p=el.tagName==="TEXTAREA"?dom.window.HTMLTextAreaElement:dom.window.HTMLInputElement;Object.getOwnPropertyDescriptor(p.prototype,"value").set.call(el,value);el.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});await settle();};
const reset=detail=>act(async()=>{window.dispatchEvent(new dom.window.CustomEvent("medicuria:session-reset",{detail}));});

/** The visit's note service: one draft, one revision a command, and the person whose sign-in the request came with. */
function noteService(){
 const s={revision:3,text:null,id:null,sent:[]};
 answer=(url,init)=>{
  const auth=session(url);if(auth)return auth;
  if(!url.includes("/longitudinal/"))return null;
  if(!signedIn)return {status:401,body:{error:"identity_denied"}};
  if(url.endsWith("/summary"))return {body:{data:{revision:s.revision}}};
  if(url.includes("/note-index"))return {body:{data:{notes:s.text?[{id:s.id,status:"DRAFT",author:ME,parent:null}]:[],nextId:null}}};
  if(s.id&&url.endsWith("/notes/"+s.id))return {body:{data:{id:s.id,status:"DRAFT",title:"",sections:{history:s.text},confidential:false}}};
  if(url.endsWith("/commands")){const b=JSON.parse(init.body);s.id=b.inputs.noteId;s.sent.push({...b,by:signedIn});if(b.operation==="note.set_section")s.text=b.inputs.text;return {body:{revision:++s.revision,replay:false}};}
  return null;
 };
 return s;
}
function NotePage({staff,facility="F1"}){
 const {CurrentStaff,CurrentFacility}=load("apps/web/components/app-shell/CurrentStaff.tsx"),{useVisitNote}=load("apps/web/components/consultation/use-visit-note.ts");
 const Note=()=>{const desk=useVisitNote(A.patient,A.stay,true);NotePage.desk=desk;return h("p",null,desk.state.fields.history);};
 return h(CurrentStaff.Provider,{value:staff},h(CurrentFacility.Provider,{value:facility},h(Note)));
}
test("the consultation note is saved and reopened after signing in again; another person or facility never sees or sends it",async()=>{
 const s=noteService();signIn(ME,"first");
 let p=await mount(h(NotePage,{staff:ME}));
 await act(async()=>NotePage.desk.set({history:"Fever since Monday"},{save:false}));
 signIn(null,"");document.cookie="__Host-synq_ops_csrf=; Path=/; Secure; Max-Age=0";
 await act(async()=>{assert.equal(await NotePage.desk.flush(),false);});assert.equal(s.sent.length,0);
 assert.equal(p.host.textContent,"Fever since Monday");
 signIn(ME,"second");await p.close();p=await mount(h(NotePage,{staff:ME}));
 assert.equal(p.host.textContent,"Fever since Monday","reopening keeps the text");
 await act(async()=>{assert.equal(await NotePage.desk.flush(),true);});assert.equal(s.text,"Fever since Monday");
 // Somebody else signs in in another tab while this page is still open.
 await act(async()=>NotePage.desk.set({history:"Not yet saved"},{save:false}));const before=s.sent.length;
 signIn(OTHER,"third");await act(async()=>{assert.equal(await NotePage.desk.flush(),false);});
 assert.equal(s.sent.length,before,"nothing goes out under another name");
 await p.show(h(NotePage,{staff:OTHER}));assert.doesNotMatch(p.host.textContent,/Fever|Not yet/);
 await p.close();
 signIn(ME,"fourth");p=await mount(h(NotePage,{staff:ME}));await act(async()=>NotePage.desk.set({history:"Ward text"},{save:false}));
 await p.show(h(NotePage,{staff:ME,facility:"F2"}));assert.doesNotMatch(p.host.textContent,/Ward text/);
 await p.show(h(NotePage,{staff:ME}));await act(async()=>NotePage.desk.set({history:"Kept"},{save:false}));
 await reset({samePerson:true});await p.close();p=await mount(h(NotePage,{staff:ME}));assert.equal(p.host.textContent,"Kept");
 await act(async()=>NotePage.desk.set({history:"Never sent"},{save:false}));
 await reset({samePerson:false});await p.close();p=await mount(h(NotePage,{staff:ME}));assert.doesNotMatch(p.host.textContent,/Never sent/,"signing out forgets it");
 await p.close();
});
test("a lost answer followed by an ended sign-in repeats the same command",async()=>{
 const {createVisitNote}=await import("../apps/web/lib/consultation/visit-note.mjs");
 const sent=[],answers=[0,401,200];let n=0,revision=5;
 const note=createVisitNote({staff:()=>ME,newId:()=>"id-"+(++n),later:()=>()=>{},read:async p=>p==="summary"?{status:200,body:{data:{revision}}}:{status:200,body:{data:{notes:[],nextId:null}}},
  send:async b=>{sent.push(b);const status=answers.shift()??200;return {status,body:status===200?{revision:b.expectedRevision+1}:null};}});
 await note.open();note.set({history:"x"},{save:false});
 assert.equal(await note.flush(),false);assert.equal(await note.flush(),false);assert.equal(await note.flush(),true);
 assert.equal(sent[0].commandId,sent[1].commandId);assert.equal(sent[1].commandId,sent[2].commandId);
});
test("patient attributes: the typed values and the command stay after a 401, and go for the next person",async()=>{
 const ids=[];let refuse=true;
 answer=(url,init)=>session(url)??(url.includes("attribute-codes")?{body:{items:[]}}:url.includes("attributes/")?init?.method==="POST"?(ids.push(JSON.parse(init.body).commandId),refuse?{status:401,body:{error:"identity_denied"}}:{status:503,body:{error:"unavailable"}}):{body:{items:[]}}:null);
 const {PatientAttributesPanel}=load("apps/web/components/registry/PatientAttributes.tsx");
 const p=await mount(h(PatientAttributesPanel,{patientId:A.patient,lang:"en",editable:true}));
 await act(async()=>{const k=document.getElementById("at-kind");Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype,"value").set.call(k,"ADDRESS");k.dispatchEvent(new dom.window.Event("change",{bubbles:true}));});await settle();
 await typeIn(document.getElementById("at-l1"),"12 Rue Joss");await typeIn(document.getElementById("at-loc"),"Douala");await typeIn(document.getElementById("at-cty"),"CM");
 const add=()=>[...p.host.querySelectorAll("fieldset button")].at(-1);
 await press(add());assert.equal(ids.length,1,p.host.textContent);assert.equal(document.getElementById("at-l1").value,"12 Rue Joss");assert.match(p.host.textContent,/sign-in has ended/);
 refuse=false;await press(add());assert.equal(ids[1],ids[0],"the same command");
 await reset();await settle();assert.equal(document.getElementById("at-l1"),null);assert.doesNotMatch(p.host.innerHTML,/Rue Joss/);await p.close();
});
test("imaging report: the typed report stays after a 401 and is saved with the same command; the next person never sees it",async()=>{
 const row={requestId:A.stay,patientId:A.patient,encounterId:id(3,1),accessionNumber:"A1",procedureDisplay:"Chest X-ray",modalityCode:"CR",priority:"ROUTINE",lifecycleState:"ACQUIRED",version:1,rowVersion:1,requestedAt:"2026-12-23T08:00:00Z",cancelledAt:null};
 const ids=[];let status=401;
 answer=(url,init)=>{
  const auth=session(url);if(auth)return auth;
  if(!url.includes("/imaging/"))return null;
  if(init?.method==="POST"){ids.push(JSON.parse(init.body).commandId);return {status,body:{error:status===401?"identity_denied":"unavailable"}};}
  if(url.includes("requests/"+A.stay))return {body:{...row,bookings:[],reports:[],events:[],acquisition:null}};
  if(url.includes("worklists/requests"))return {body:{items:[row]}};
  return {body:{items:[]}};
 };
 const {ImagingWorkbench}=load("apps/web/components/imaging/ImagingWorkbench.tsx");
 const p=await mount(h(ImagingWorkbench,{screen:"M12-S06"}));
 await press([...document.querySelectorAll("button")].find(b=>/Write/.test(b.textContent)));
 const boxes=()=>[...document.querySelectorAll("form textarea")];
 await typeIn(boxes()[0],"Clear lungs");if(boxes()[1])await typeIn(boxes()[1],"Normal");
 const save=()=>[...document.querySelectorAll("button")].find(b=>/Save draft/.test(b.textContent));
 await press(save());assert.equal(ids.length,1);assert.equal(boxes()[0].value,"Clear lungs");assert.match(document.body.textContent,/sign-in has ended/);
 status=503;await press(save());assert.equal(ids[1],ids[0],"the same command");
 await reset();await settle();assert.ok(!boxes().some(b=>b.value));assert.doesNotMatch(document.body.innerHTML,/Clear lungs/);await p.close();
});
test("imaging: a request whose safety screening is not cleared opens from its page and can be cancelled, not booked",async()=>{
 const row={requestId:A.stay,patientId:A.patient,accessionNumber:"A7",procedureDisplay:"Head CT",modalityCode:"CT",priority:"ROUTINE",screeningState:"PENDING_REVIEW",lifecycleState:"REQUESTED",version:4,cancelledAt:null};
 const sent=[];
 answer=(url,init)=>session(url)??(!url.includes("/imaging/")?null:init?.method==="POST"?(sent.push({url,body:JSON.parse(init.body)}),{body:{}}):url.includes("requests/"+A.stay)?{body:{...row,bookings:[],reports:[],events:[],acquisition:null}}:{body:{items:[]}});
 const {ImagingWorkbench,carry}=load("apps/web/components/imaging/ImagingWorkbench.tsx");carry(A.stay);
 const p=await mount(h(ImagingWorkbench,{screen:"M12-S03"}));await settle();
 assert.match(document.body.textContent,/Head CT/);
 assert.equal([...document.querySelectorAll("form button[type=submit]")].every(b=>b.disabled),true,"not cleared: no booking");
 await typeIn(document.getElementById("im-rsn"),"PATIENT_DECLINED");await press(document.querySelector("form .button-danger"));
 await press([...document.querySelectorAll("dialog button,[role=alertdialog] button")].filter(b=>/Cancel request|Cancel order|Cancel the/i.test(b.textContent)).at(-1));await settle();
 assert.equal(sent.length,1,document.body.textContent.slice(-300));assert.match(sent[0].url,/cancel$/);assert.equal(sent[0].body.expectedVersion,4);await p.close();
});
test("nursing handover: a 401 leaves the typed handover on the page; the next person never sees it",async()=>{
 answer=(url)=>session(url)??(url.includes("my-handovers")?{hold:true,status:401,body:{error:"identity_denied"}}:url.includes("/nursing/")?{body:{tasks:[],handovers:[],carePlans:[],policies:[]}}:null);
 const {handOffActivePatient}=load("apps/web/lib/patient-context/active-patient.ts");handOffActivePatient({patient:A.patient,encounter:A.stay});
 const mod=load("apps/web/components/nursing/NursingWorkbench.tsx"),p=await mount(h(mod.NursingWorkbench,{screen:"M10-S04"}));
 await press(document.querySelector("[data-open-new-handover]"));
 await typeIn(document.getElementById("nw-situation"),"Post-op day 1");await letGo();
 assert.equal(document.getElementById("nw-situation")?.value,"Post-op day 1");assert.match(document.body.textContent,/sign-in has ended/);
 await reset();await settle();assert.doesNotMatch(document.body.innerHTML,/Post-op day 1/);assert.ok(!document.getElementById("nw-situation")?.value);await p.close();
});
test("medicines round: a slow answer never puts the birth date of the patient before on the next one",async()=>{
 const src=readFileSync(path.join(root,"apps/web/components/nursing/NurseMedicationRound.tsx"),"utf8").replaceAll("\r\n","\n");
 const code=src.slice(src.indexOf(" const personFor="),src.indexOf(" useEffect(()=>{void loadWork"));
 const waiting={},shown=[];
 const loadPerson=new Function("useRef","setPerson","cachedGetJson",ts.transpile(code,{target:ts.ScriptTarget.ES2022})+";return loadPerson;")(v=>({current:v}),v=>shown.push(v),url=>new Promise((ok,no)=>{waiting[url.split("/").at(-1)]={ok,no};}));
 const first=loadPerson("a"),second=loadPerson("b");
 waiting.b.ok({status:200,body:{patientId:"b",dateOfBirth:"1990-02-02"}});await second;waiting.a.ok({status:200,body:{patientId:"a",dateOfBirth:"1950-01-01"}});await first;
 assert.deepEqual(shown.at(-1),{dob:"1990-02-02"});
 const third=loadPerson("c"),fourth=loadPerson("d");waiting.d.ok({status:200,body:{patientId:"d",dateOfBirth:"2000-03-03"}});await fourth;waiting.c.no(new Error("late"));await third;
 assert.deepEqual(shown.at(-1),{dob:"2000-03-03"});
});
test("signing out asks first when words may not be saved, here or in another tab; searches, the self-saving note and kept values do not ask",async()=>{
 const u=load("apps/web/components/app-shell/unsaved-text.ts"),stop=u.watchTyping();
 const box=document.createElement("div");box.innerHTML='<textarea></textarea><input type="search"><div role="search"><input type="text"></div><textarea data-note-field="plan"></textarea>';document.body.append(box);
 const write=(el,value)=>{el.dispatchEvent(new dom.window.Event("focusin",{bubbles:true}));el.value=value;el.dispatchEvent(new dom.window.Event("input",{bubbles:true}));};
 const [area,search,inSearch,note]=box.querySelectorAll("textarea,input");
 for(const el of [search,inSearch,note])write(el,"words");assert.equal(u.hasUnsavedText(),false);
 write(area,"Ten boxes");assert.equal(u.hasUnsavedText(),true);
 write(area,"");assert.equal(u.hasUnsavedText(),false,"emptied again, as a form after saving");
 const guard=e=>e.preventDefault();window.addEventListener("beforeunload",guard);assert.equal(u.hasUnsavedText(),true,"a page that would ask before it closes");window.removeEventListener("beforeunload",guard);
 // Two tabs share one module here: the answer comes from the channel, as from another tab. Node's own channel does not accept jsdom's events.
 const open=new Set(),own=globalThis.BroadcastChannel;
 globalThis.BroadcastChannel=class{constructor(){open.add(this);} close(){open.delete(this);} postMessage(data){for(const c of [...open])if(c!==this)setTimeout(()=>open.has(c)&&c.onmessage?.({data}),0);}};
 write(area,"Ten boxes");const closed=u.answerTabs("mine");
 assert.equal(await u.otherTabsUnsaved("mine"),true);assert.equal(await u.otherTabsUnsaved("somebody-else"),false);closed();
 assert.equal(await u.otherTabsUnsaved("mine"),false,"no answer: signing out does not wait for ever");
 assert.equal(open.size,0);globalThis.BroadcastChannel=own;
 box.remove();assert.equal(u.hasUnsavedText(),false,"the form is gone");stop();
 let asked=0;const page=()=>asked++;window.addEventListener("beforeunload",page);let went=false;u.leaveForGood(()=>{went=true;window.dispatchEvent(new dom.window.Event("beforeunload",{cancelable:true}));});
 assert.ok(went);assert.equal(asked,0,"nobody can stay on the page of a person who has signed out");window.removeEventListener("beforeunload",page);
 const shell=readFileSync(path.join(root,"apps/web/components/app-shell/AppShell.tsx"),"utf8");
 assert.match(shell,/if\(res\.ok\)\{forgetSession\(\);tellTabs\("signedOut"\)/,"a sign-out that failed forgets nothing");
 assert.match(shell,/if\(where\)\{setSignOutAsk\(where\);return;\}/);
});
test("after a new sign-in in this browser the page is covered until the server says who it is; for another person it is emptied and read again",async()=>{
 const {SessionKeeper}=load("apps/web/components/app-shell/SessionKeeper.tsx");
 let slow=false;answer=url=>{const a=session(url);return a&&slow?{...a,hold:true}:a;};signIn(ME,"k1");
 const main=document.createElement("main");main.id="app-content";document.body.append(main);
 const p=await mount(h(SessionKeeper,{lang:"en",person:ME,tag:"t",idleMs:null,locked:false}));
 let resets=0;const count=()=>resets++;window.addEventListener("medicuria:session-reset",count);
 slow=true;signIn(ME,"k2");await act(async()=>{window.dispatchEvent(new dom.window.Event("focus"));});await settle();
 assert.equal(main.style.visibility,"hidden");await letGo();assert.equal(main.style.visibility,"");assert.equal(resets,0);
 signIn(OTHER,"k3");await act(async()=>{window.dispatchEvent(new dom.window.Event("focus"));});await letGo();
 assert.equal(main.style.visibility,"hidden");assert.equal(resets,1);
 window.removeEventListener("medicuria:session-reset",count);await p.close();main.remove();
});
/** One open tab with the keeper and a page that holds typed text. */
async function keptTab(mark){
 const {SessionKeeper}=load("apps/web/components/app-shell/SessionKeeper.tsx");signIn(ME,mark);
 document.getElementById("app-content")?.remove(); // left by a test that failed: the keeper would cover that one
 const main=document.createElement("main");main.id="app-content";main.innerHTML="<textarea>Typed by A</textarea>";document.body.append(main);
 const p=await mount(h(SessionKeeper,{lang:"en",person:ME,tag:"t",idleMs:null,locked:false}));
 let resets=0;const count=()=>resets++;window.addEventListener("medicuria:session-reset",count);
 const root=document.documentElement;
 return {p,main,resets:()=>resets,covered:()=>root.hasAttribute("data-who-unknown")&&main.style.visibility==="hidden",
  open:()=>!root.hasAttribute("data-who-unknown")&&main.style.visibility==="",
  focus:async()=>{await act(async()=>{window.dispatchEvent(new dom.window.Event("focus"));});await settle();},
  retry:async()=>{await act(async()=>p.host.querySelector("[data-who-retry]").click());await settle();},
  end:async()=>{window.removeEventListener("medicuria:session-reset",count);await p.close();main.remove();}};
}
test("a lost answer after another sign-in leaves the page covered, with Try again and the sign-in link; the owner gets the text back, another person never sees it",async()=>{
 let lost=false;answer=url=>lost&&session(url)?{status:503,body:{}}:session(url);
 const tab=await keptTab("L1");assert.ok(tab.open());
 lost=true;signIn(OTHER,"L2");await tab.focus();
 assert.ok(tab.covered());assert.ok(tab.p.host.querySelector("[data-who-retry]"));assert.match(tab.p.host.querySelector("a").href,/\/login\?lang=en/);
 await tab.retry();assert.ok(tab.covered());assert.equal(tab.resets(),0);
 answer=url=>session(url)?{body:{state:"waiting"}}:null;await tab.retry();assert.ok(tab.covered(),"an answer without a name opens nothing");
 answer=url=>session(url)?{body:{state:"ended"}}:null;await tab.retry();assert.ok(tab.covered(),"nobody signed in opens nothing");
 answer=session;signIn(ME,"L3");await tab.retry();assert.ok(tab.open());assert.equal(tab.main.textContent,"Typed by A");assert.equal(tab.resets(),0);
 lost=true;answer=url=>session(url)?{status:503,body:{}}:null;signIn(OTHER,"L4");await tab.focus();assert.ok(tab.covered());
 answer=session;await tab.retry();assert.ok(tab.covered(),"covered until the page is read again");assert.equal(tab.resets(),1);
 await tab.end();
});
test("a slow answer asked before the change names the person of before and opens nothing",async()=>{
 answer=session;const tab=await keptTab("S1");
 answer=url=>session(url)?{hold:true,body:{state:"active",person:ME,tag:"t",expiresIn:900}}:null;
 await act(async()=>{window.dispatchEvent(new dom.window.Event("medicuria:sign-in-ended"));});assert.equal(held.length,1);
 // In the background the tab covers itself but asks nothing. In front it looks five times a second, and on a slow computer its own next question was held
 // here too, for ever: the button then rightly waited for that answer.
 Object.defineProperty(document,"visibilityState",{value:"hidden",configurable:true});
 try{signIn(OTHER,"S2");await letGo();assert.ok(tab.covered());assert.equal(tab.resets(),0);answer=session;}
 finally{Object.defineProperty(document,"visibilityState",{value:"visible",configurable:true});}
 await tab.retry();assert.ok(tab.covered());assert.equal(tab.resets(),1);
 await tab.end();
});
test("two tabs: a tab in the background covers itself when somebody signs in in the other one, before it is seen, also in a browser that does not report cookies",async()=>{
 answer=session;const tab=await keptTab("T1");let asked=0;answer=url=>{if(session(url))asked++;return session(url);};
 Object.defineProperty(document,"visibilityState",{value:"hidden",configurable:true});
 try{
  signIn(OTHER,"T2");await act(async()=>{await new Promise(r=>setTimeout(r,600));});
  assert.ok(tab.covered());assert.equal(asked,0);
 }finally{Object.defineProperty(document,"visibilityState",{value:"visible",configurable:true});}
 await act(async()=>{document.dispatchEvent(new dom.window.Event("visibilitychange"));});await settle();
 assert.ok(asked>0);assert.ok(tab.covered());assert.equal(tab.resets(),1);
 await tab.end();
});
test("no page of the platform empties a form because a sign-in ended",()=>{
 const pages=["OperationsWorkbench","diagnoses/DiagnosisWorkbench","encounters/EncounterCommands","forms-and-documents/TemplateDesigner","observations/ObservationCapture","triage/EmergencyIntakeWorkbench"];
 for(const f of pages){const s=readFileSync(path.join(root,"apps/web/components/"+f+".tsx"),"utf8");
  assert.doesNotMatch(s,/\[401,403,404\]\.includes\([^)]*\)\)\{?(?:scrub|clearPrivate)/,f);assert.doesNotMatch(s,/===401\)?\{?\s*clearPrivate/,f);assert.match(s,/useForgetOnNewPerson\(/,f);}
});
test("a draft kept for this tab comes back to its writer only, also when nobody signed out",async()=>{
 const {useSessionDraft}=load("apps/web/lib/ui/use-session-draft.ts"),{newPerson}=load("apps/web/lib/ui/forget-on-new-person.ts");
 const Form=({owner})=>{const [v,setV]=React.useState({});Form.set=setV;useSessionDraft({owner,scope:"ops.M22.S1",values:v,onRestore:setV});return h("p",null,v.words??"");};
 let p=await mount(h(Form,{owner:ME}));await act(async()=>Form.set({words:"Ten boxes"}));await p.close();
 p=await mount(h(Form,{owner:null}));assert.equal(p.host.textContent,"");await p.close();
 p=await mount(h(Form,{owner:ME}));assert.equal(p.host.textContent,"Ten boxes");await act(async()=>{newPerson(true);});await p.close();
 p=await mount(h(Form,{owner:ME}));assert.equal(p.host.textContent,"Ten boxes");await p.close();
 p=await mount(h(Form,{owner:OTHER}));assert.equal(p.host.textContent,"");await p.close();
 assert.ok(!Object.values(dom.window.sessionStorage).some(x=>/Ten boxes/.test(x)),"and it is gone from this browser");
});
test("the visit opens when nothing about the sign-in changed; the service itself says when nobody is signed in",async()=>{
 const {handsSince}=load("apps/web/components/app-shell/person-now.ts");
 assert.equal(await handsSince(null,null,ME),"same");assert.equal(await handsSince("a","a",ME),"same");
 document.cookie="__Host-synq_ops_csrf=; Path=/; Secure; Max-Age=0";assert.equal(await handsSince("a",null,ME),"wait");
});
test("emergency arrival with a lost reply: the same person repeats the same request; another person neither sends nor sees it",async()=>{
 const sent=[];answer=(url,init)=>session(url)??(url.includes("emergency-intake")?(sent.push(init.body),{body:{caseId:"invalid"}}):null);
 signIn(ME,"i1");const {CurrentStaff}=load("apps/web/components/app-shell/CurrentStaff.tsx"),{EmergencyIntakeWorkbench}=load("apps/web/components/triage/EmergencyIntakeWorkbench.tsx");
 const p=await mount(h(CurrentStaff.Provider,{value:ME},h(EmergencyIntakeWorkbench)));
 const send=async()=>{await act(async()=>{p.host.querySelector('button[type="submit"]').closest("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));});await settle();};
 await send();assert.equal(sent.length,1);assert.match(p.host.textContent,/unconfirmed/);assert.ok(document.getElementById("ei-name").matches(":disabled"));
 signIn(ME,"i2");await send();assert.equal(sent.length,2);assert.equal(sent[1],sent[0]);
 signIn(OTHER,"i3");await send();assert.equal(sent.length,2);assert.match(p.host.textContent,/Check the previous arrival/);assert.ok(!document.getElementById("ei-name").matches(":disabled"));
 await p.close();
});
test("the cover keeps its button: closed by the browser it opens again, and when the page was not read again it offers Try again",async()=>{
 answer=session;const tab=await keptTab("C1");
 answer=url=>session(url)?{status:503,body:{}}:null;signIn(OTHER,"C2");await tab.focus();
 const d=tab.p.host.querySelector("dialog");assert.ok(d.open);
 await act(async()=>{d.open=false;d.dispatchEvent(new dom.window.Event("close"));});assert.ok(d.open,"a second Escape");
 answer=session;await tab.retry();assert.equal(tab.resets(),1);
 await act(async()=>{await new Promise(r=>setTimeout(r,3100));});
 assert.ok(tab.covered());assert.ok(tab.p.host.querySelector("[data-who-retry]"),"still here after the reading again");
 await tab.end();
});
