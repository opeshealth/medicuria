// The address bar of a staff page never shows the long internal number of a record; the page still opens, refreshes and goes Back on it.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fullAddress,installPlainAddress,linkAddress,pageRefreshed,RECORD_ADDRESS_PAGES,splitAddress} from "../apps/web/lib/patient-context/plain-address.ts";

const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",ORIGIN="https://medicuria.hospital";
const TRIAGE="/workforce/triage/triage-assessment",OPEN=TRIAGE+"?open=record";

/** A browser tab: one list of history entries, as window.history keeps it. */
function tab(address,state=null){
 const entries=[{url:new URL(address,ORIGIN),state}];let at=0;const listeners={},loads=[];
 const go=(state_,url,push)=>{const next={url:url==null?entries[at].url:new URL(String(url),entries[at].url),state:state_===undefined?null:structuredClone(state_)};
  if(push){entries.splice(at+1);entries.push(next);at++;}else entries[at]=next;};
 const location={get href(){return entries[at].url.href;},get pathname(){return entries[at].url.pathname;},get search(){return entries[at].url.search;},get hash(){return entries[at].url.hash;},origin:ORIGIN,replace:url=>loads.push(url)};
 const history={get state(){return entries[at].state;},pushState:(s,_t,u)=>go(s,u,true),replaceState:(s,_t,u)=>go(s,u,false)};
 const win={location,history,setTimeout:()=>0,addEventListener:(name,run)=>{(listeners[name]??=[]).push(run);}};
 return {win,location,history,entries,loads,bar:()=>location.pathname+location.search+location.hash,
  move:by=>{at+=by;for(const run of listeners.popstate??[])run({state:history.state});},
  hash:h=>{const u=new URL(entries[at].url);u.hash=h;go(null,u,true);for(const run of listeners.popstate??[])run({state:null});}};
}
const inTab=(t,run)=>{globalThis.window=t.win;try{return run();}finally{delete globalThis.window;}};
const NEXT={__NA:true,tree:"t"};

test("only staff addresses with a long number are shortened; other keys stay",()=>{
 assert.deepEqual(splitAddress(TRIAGE+"?case="+A),{shown:OPEN,kept:TRIAGE+"?case="+A});
 assert.equal(splitAddress("/workforce/emergency?view=patients&case="+A).shown,"/workforce/emergency?view=patients&open=record");
 assert.equal(splitAddress("/workforce/hr/staff/"+A+"?tab=leave").shown,"/workforce/hr/staff?open=record");
 assert.equal(splitAddress("/workforce/stores/receiving-queue/"+A+"/GRN-7").shown,"/workforce/stores/receiving-queue?open=record");
 assert.equal(splitAddress("/workforce/laboratory/orders/"+A).shown,"/workforce/laboratory/orders/record");
 // The desks of the home page: the clerk who has just registered a patient sees the desk in the address, never the patient's internal number.
 assert.deepEqual(splitAddress("/workforce?desk=identify&arrival="+A+"&patient="+B),{shown:"/workforce?desk=identify&open=record",kept:"/workforce?desk=identify&arrival="+A+"&patient="+B});
 for(const same of ["/workforce","/workforce?desk=arrivals","/workforcex?patient="+A,"/workforce/stock-requests/REQ-2026-0004","/workforce/wards/w-07","/workforce/emergency?view=patients",OPEN,"/verify/print/a/b/"+A,"/portal/patient?x="+A])
  assert.deepEqual(splitAddress(same),{shown:same,kept:null});
});

test("a desk of the home page keeps its patient through a refresh and Back",()=>{
 const t=tab("/workforce?desk=register&arrival="+A);installPlainAddress(t.win);
 t.history.pushState(NEXT,"","/workforce?desk=identify&arrival="+A+"&patient="+B);
 assert.equal(t.bar(),"/workforce?desk=identify&open=record");
 inTab(t,()=>assert.equal(new URLSearchParams(fullAddress().search).get("patient"),B));
 const again=tab(t.bar(),t.history.state);installPlainAddress(again.win);
 assert.deepEqual(again.loads,["/workforce?desk=identify&arrival="+A+"&patient="+B]);
});

test("opening a record writes the plain address and the page still reads its record",()=>{
 const t=tab("/workforce/triage");installPlainAddress(t.win);
 t.history.pushState(NEXT,"",TRIAGE+"?case="+A);
 assert.equal(t.bar(),OPEN);
 inTab(t,()=>{assert.equal(new URLSearchParams(fullAddress().search).get("case"),A);
  assert.equal(linkAddress({getAttribute:()=>"#part",href:""}).search,"?case="+A,"a part of the page stays on the record");
  assert.equal(linkAddress({getAttribute:()=>TRIAGE,href:""}).search,"","the list is another page");});
});

test("closing the record forgets it, also when the old state is written back",()=>{
 const t=tab(TRIAGE);installPlainAddress(t.win);
 t.history.replaceState(NEXT,"",TRIAGE+"?case="+A);
 t.history.replaceState(t.history.state,"",TRIAGE);
 inTab(t,()=>assert.equal(fullAddress().search,""));
 assert.equal(JSON.stringify(t.history.state).includes(A),false);
});

test("a refresh asks for the full address again, a plain address alone does not",()=>{
 const t=tab(TRIAGE);installPlainAddress(t.win);t.history.replaceState(NEXT,"",TRIAGE+"?case="+A);
 const again=tab(t.bar(),t.history.state);installPlainAddress(again.win);
 assert.deepEqual(again.loads,[TRIAGE+"?case="+A]);
 again.history.replaceState(NEXT,"",OPEN);
 assert.ok(JSON.stringify(again.history.state).includes(A),"the page being left cannot lose the record");
 assert.equal(typeof again.win.fetch,"function","and its requests are held back");
 const fresh=tab(OPEN);installPlainAddress(fresh.win);assert.deepEqual(fresh.loads,[]);
 // The browser keeps the entry when the address it shows is asked for again. The list has another address, so it stays the list.
 const list=tab(TRIAGE,t.history.state);installPlainAddress(list.win);assert.deepEqual(list.loads,[],"asking for the list never opens the last record");
 const foreign=tab("/workforce/emergency",t.history.state);installPlainAddress(foreign.win);assert.deepEqual(foreign.loads,[],"a record of another page is never used");
});

test("Back and Forward bring back the record of that step, never another one; tabs are separate",()=>{
 const t=tab(TRIAGE),other=tab(TRIAGE);installPlainAddress(t.win);installPlainAddress(other.win);
 t.history.pushState(NEXT,"",TRIAGE+"?case="+A);
 t.history.pushState(NEXT,"",TRIAGE+"?case="+B);
 other.history.pushState(NEXT,"",TRIAGE+"?case="+B);
 assert.equal(t.entries.length,3);
 t.move(-1);
 assert.equal(t.location.search,"?case="+A,"the router reads the full address of the step");
 t.history.replaceState(NEXT,"",TRIAGE+"?case="+A);
 assert.equal(t.bar(),OPEN,"and writes the plain one");
 inTab(t,()=>assert.match(fullAddress().search,new RegExp(A)));
 t.move(-1);inTab(t,()=>assert.equal(fullAddress().search,"","the list has no record"));
 inTab(other,()=>assert.match(fullAddress().search,new RegExp(B)));
});

test("a record never has the address of its list, and the same record twice is one step",()=>{
 const t=tab("/workforce/home");installPlainAddress(t.win);
 t.history.pushState(NEXT,"",TRIAGE+"?case="+A);
 t.history.pushState(NEXT,"",TRIAGE+"?case="+A);
 assert.equal(t.entries.length,2);
 for(const [link,list] of [[TRIAGE+"?case="+A,TRIAGE],["/workforce?desk=patients&patient="+A,"/workforce?desk=patients"],["/workforce/hr/staff/"+A,"/workforce/hr/staff"],["/workforce/billing/invoices/"+A,"/workforce/billing/invoices"]])
  assert.notEqual(splitAddress(link).shown,list);
});

test("a jump to a part of the page keeps the record for a refresh",()=>{
 const t=tab(TRIAGE);installPlainAddress(t.win);t.history.replaceState(NEXT,"",TRIAGE+"?case="+A);
 t.hash("app-content");
 assert.equal(t.bar(),OPEN+"#app-content");assert.equal(t.history.state.__NA,true);
 inTab(t,()=>assert.equal(fullAddress().search,"?case="+A));
});

test("a kept record comes back after a refresh of that page only: never for a typed address or a menu item",()=>{
 const real=Object.getOwnPropertyDescriptor(globalThis,"performance"),load=(type,at)=>Object.defineProperty(globalThis,"performance",{configurable:true,value:{getEntriesByType:()=>[{type,name:ORIGIN+at}]}});
 const t=tab(TRIAGE);
 try{
  load("navigate",TRIAGE);assert.equal(inTab(t,pageRefreshed),false,"typed or shared");
  load("back_forward",TRIAGE);assert.equal(inTab(t,pageRefreshed),false);
  load("reload",TRIAGE);assert.equal(inTab(t,pageRefreshed),true);
  assert.equal(inTab(t,pageRefreshed),false,"a later step of the same page load");
 }finally{Object.defineProperty(globalThis,"performance",real);}
});

test("the plain address of every one-record page names nobody and reads nothing",()=>{
 const web=new URL("../apps/web/",import.meta.url),read=p=>readFileSync(new URL(p,web),"utf8");
 for(const base of RECORD_ADDRESS_PAGES){
  const page=read("app"+base+"/record/page.tsx");
  assert.match(page,/export default function Page\(\)\{return <RecordNotChosen kind="[a-zA-Z]+" title=\{TITLE\}\/>;\}/,base);
  assert.doesNotMatch(page,/fetch|cookies|searchParams|redirect/,base);
 }
 const none=read("components/record-detail/RecordNotChosen.tsx");
 assert.match(none,/data-record-none/);assert.doesNotMatch(none,/fetch|useLoad|sessionStorage|localStorage|useEffect/);
 assert.match(read("components/triage/TriageAssessmentWorkspace.tsx"),/if\(!refreshed\)\{keepCase\(""\);return;\}/);
 assert.doesNotMatch(read("components/nutrition/ui.tsx"),/sessionStorage/);
});

test("every shortened record address is a page, and pages read the address through fullAddress",()=>{
 const web=new URL("../apps/web/",import.meta.url);
 for(const base of RECORD_ADDRESS_PAGES)assert.ok(existsSync(new URL("app"+base+"/record/page.tsx",web)),base);
 assert.match(readFileSync(new URL("instrumentation-client.ts",web),"utf8"),/installPlainAddress\(\)/);
 const wrong=[];
 (function walk(dir){for(const e of readdirSync(new URL(dir,web),{withFileTypes:true})){
  if(e.isDirectory()){walk(dir+e.name+"/");continue;}
  if(!/\.tsx?$/.test(e.name)||/^components\/patient-portal\//.test(dir))continue;
  // Reading a record key straight from the address bar finds nothing any more.
  if(/URLSearchParams\((window\.)?location\.search\)\.(get|has)\("(case|patient|patientId|encounter|encounterId|order|orderId|record|id|item|invoice|staffId|report|result|episode|ref)"\)/.test(readFileSync(new URL(dir+e.name,web),"utf8")))wrong.push(join(dir,e.name));
 }})("components/");
 assert.deepEqual(wrong,[]);
});
