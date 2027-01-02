// One press for a decision (owner, 24 December 2026): the case, the reason and both answers stand on one page. Synthetic answers, real components.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce/analytics/director",pretendToBeVisual:true});
for(const k of ["document","HTMLElement","Element","Node","Event","MouseEvent","HTMLInputElement","HTMLTextAreaElement","HTMLSelectElement","HTMLAnchorElement","sessionStorage","localStorage"])globalThis[k]=dom.window[k];
globalThis.window=dom.window;dom.window.scrollTo=()=>{};for(const k of ["addEventListener","removeEventListener","dispatchEvent"])globalThis[k]=dom.window[k].bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.HTMLDialogElement&&Object.assign(dom.window.HTMLDialogElement.prototype,{showModal(){this.open=true;},close(){this.open=false;}});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React;
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/navigation")return {redirect:to=>{throw Object.assign(Error("redirect"),{to});},useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(dom.window.location.search),usePathname:()=>"/workforce/analytics/director"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>React.createElement("a",p,children)};
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
   if(name.endsWith("ui/ActionButton"))return {...STUB.actions};
  if(name.endsWith("viewer-access"))return {mayRead:()=>true};
  if(name.endsWith("load-shell-state"))return {loadShellState:async()=>({roleProfile:STUB.profile})};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{defaultCurrency:"XAF"},timeZone:"Africa/Douala"}),showTime:v=>String(v),showDateTime:v=>String(v),facilityZone:()=>"Africa/Douala",facilityToday:()=>"2026-12-23",facilityCurrencyCode:()=>"XAF",facilityDayOf:v=>String(v).slice(0,10),facilityClock:()=>"08:00",facilityInstant:(d,t)=>d&&t?d+"T"+t+":00.000Z":null,showDate:v=>String(v)};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
const STUB={profile:"R31",actions:{useCapabilities:()=>({can:()=>true,known:true,ready:true}),ActionButton:()=>null}};
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const RECORDS={
 "leave-requests":[{id:id(1),staffId:id(11),staffName:"Ada Example",leaveType:"ANNUAL",startsOn:"2027-01-04",endsOn:"2027-01-08",status:"SUBMITTED",version:3,reason:"Family"}],
 "grant-admin/requests":[{request_id:id(2),actor_id:id(12),permissions:["m1:read"],status:"PENDING",valid_until:"2027-01-08T00:00:00Z",created_at:"2026-12-23T08:00:00Z"}],
};
let sent=[],lose=0;
globalThis.fetch=async(url,init={})=>{
 const at=String(url);
 if((init.method??"GET")!=="GET"){sent.push({at,body:JSON.parse(init.body),key:init.headers["Idempotency-Key"]});if(lose-->0)throw new TypeError("lost");return {ok:true,status:200,headers:new Map(),json:async()=>({}),text:async()=>"{}"};}
 const k=Object.keys(RECORDS).find(x=>at.includes(x)),b={items:k?RECORDS[k]:[],total:k?1:0,departments:[],positions:[]};
 return {ok:true,status:200,headers:new Map(),json:async()=>b,text:async()=>JSON.stringify(b)};
};
const wait=()=>act(async()=>{await new Promise(r=>setTimeout(r,25));});
async function show(element){sent=[];lose=0;const host=document.body.appendChild(document.createElement("div")),root=createRoot(host);await act(async()=>{root.render(element);});await wait();await wait();
 return {host,done:async()=>{await act(async()=>root.unmount());host.remove();}};}
const button=(host,label)=>[...host.querySelectorAll("button")].find(b=>b.textContent.trim()===label);
const click=async el=>{assert.ok(el,"the button is there");await act(async()=>el.click());await wait();};
const type=async(el,value)=>act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,"value").set.call(el,value);el.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
const record=(list,key)=>{const {PeopleFrame}=load("apps/web/components/hr/people/Frame.tsx"),{RecordPage}=load("apps/web/components/hr/people/RecordPage.tsx");
 return React.createElement(PeopleFrame,{profile:"R31"},React.createElement(RecordPage,{listKey:list,id:key}));};

test("an access request is decided on its page in one press, by the identity service; a lost reply is sent again as the same request",async()=>{
 const {host,done}=await show(record("access",id(2)));
 lose=1;await click(button(host,"Approve"));await click(button(host,"Approve"));
 assert.equal(sent.length,2);assert.match(sent[0].at,new RegExp("grant-admin/requests/"+id(2)+"/decision$"));assert.deepEqual(sent[0].body,{decision:"approve"});
 assert.ok(sent[0].key);assert.equal(sent[0].key,sent[1].key);assert.equal(host.querySelector("textarea"),null,"this service keeps no note, so none is asked");
 await done();
});
test("leave is refused in one press with the reason written beside the request, never without one",async()=>{
 const {host,done}=await show(record("leave",id(1)));
 await click(button(host,"Refuse"));
 assert.equal(sent.length,0);assert.equal(document.activeElement,host.querySelector("textarea"),"the cursor goes to the reason");
 await type(host.querySelector("textarea"),"The ward is short that week");await click(button(host,"Refuse"));
 assert.equal(sent.length,1);assert.deepEqual([sent[0].body.approve,sent[0].body.expectedVersion,sent[0].body.note],[false,3,"The ward is short that week"]);
 await done();
});
test("the decision on a staff account stands under the choice: the tick and one press, or the reason and one press",async()=>{
 const {StaffRequestDecision}=load("apps/web/components/identity-and-access/StaffRequestDecision.tsx");
 const requests=[{key:"a",account:{account_id:id(3),given_name:"Bea",family_name:"Example"},job:{assignment_id:id(4),job_code:"nurse",name_en:"Nurse",name_fr:"Infirmier"}}];
 const {host,done}=await show(React.createElement(StaffRequestDecision,{requests,lang:"en",onDone(){}}));
 await click(button(host,"Approve"));assert.equal(sent.length,0,"nothing without the tick");
 await click(button(host,"Refuse"));assert.equal(sent.length,0,"nothing without a reason");
 await act(async()=>host.querySelector("input[type=checkbox]").click());await click(button(host,"Approve"));
 assert.equal(sent.length,1);await done();
});
test("the address in the notices of human resources opens the director's approvals, and payroll for the others",async()=>{
 const page=load("apps/web/app/workforce/hr/approval/page.tsx").default;
 const to=async profile=>{STUB.profile=profile;try{await page();}catch(e){return e.to;}};
 for(const p of ["R38","R38A","R38D"])assert.equal(await to(p),"/workforce/analytics/director?view=approvals",p);
 assert.doesNotMatch(await to("R32D"),/analytics/);
 const one=load("apps/web/app/workforce/hr/approval/[id]/page.tsx").default;
 const open=async(profile,key)=>{STUB.profile=profile;try{await one({params:Promise.resolve({id:key})});}catch(e){return e.to;}};
 assert.equal(await open("R38",id(7)),"/workforce/analytics/director?view=approvals&key="+id(7),"the notice opens the request itself");
 assert.equal(await open("R38","x&y"),"/workforce/analytics/director?view=approvals");assert.doesNotMatch(await open("R32D",id(7)),/analytics/);
});
test("an emergency alert on the home opens that very message",()=>{
 assert.match(readFileSync(path.join(root,"apps/web/components/notifications/HomeUrgentAlerts.tsx"),"utf8"),/href=\{notificationHref\(x\.id\)\}/);
});
test("menus: no icon stands for two lines, and Notifications shows the number of the bell",()=>{
 const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
 const {drawn}=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 for(const job of ["R38","R39","R47","JOB-ITADMINISTRATOR"]){
  const icons=drawn[job].sections.flatMap(s=>s.items).map(i=>i.icon);
  assert.deepEqual(icons.filter((x,i)=>icons.indexOf(x)!==i),[],job);
 }
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/onCount=\{setNoticeCount\}/);assert.match(shell,/notices\?noticeCount\?\?0/);
 assert.match(shell,/noticesWaiting:"unread"/);assert.match(shell,/noticesWaiting:"non lues"/);
});
test("nothing is offered that is not kept: an own overtime declaration reaches the service, no certificate file with a leave request",()=>{
 const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
 // Own overtime was hidden until the service kept it; since V1560 it does (POST me/requests), and nobody decides their own request.
 assert.match(read("apps/web/components/hr/pay/Home.tsx"),/form==="overtime"&&<AddOvertime mine /);
 assert.match(read("apps/web/components/hr/pay/RegisterData.tsx"),/mine\?"me\/requests":"overtime\/requests",\{body:mine\?\{kind:"OVERTIME"/);
 const forms=read("apps/web/components/hr/people/forms.ts");
 assert.doesNotMatch(forms,/k:"proof"/);assert.match(forms,/give the paper to Human Resources/);
});
test("a drawn form closes itself once saved and says so; a refusal keeps it open with what was typed",async()=>{
 const {useForms,DwCtx}=load("apps/web/components/dashboards/dw/dw.tsx"),box=document.createElement("div");document.body.append(box);const rootNode=createRoot(box);
 let forms,answer="Not on duty";
 const spec={title:"Stand down",submit:"Save",fields:[{k:"reason",label:"Reason",req:true,value:"Over"}],run:async()=>answer};
 function Page(){forms=useForms();return forms.node;}
 const press=()=>act(async()=>{box.querySelector("form").dispatchEvent(new window.Event("submit",{bubbles:true,cancelable:true}));});
 await act(async()=>rootNode.render(React.createElement(DwCtx.Provider,{value:{L:"en",doc(){}}},React.createElement(Page))));
 await act(async()=>forms.open(spec));
 await press();
 assert.match(box.querySelector("[role=alert]").textContent,/Not on duty/);assert.equal(box.querySelector("[name=reason]").value,"Over");
 answer=undefined;await press();
 assert.equal(box.querySelector("form"),null);assert.match(box.querySelector("[role=status]").textContent,/Stand down: saved/);
 await act(async()=>forms.open(spec));assert.doesNotMatch(box.textContent,/: saved/);
 await act(async()=>rootNode.unmount());box.remove();
});
test("the notice of an access request is installed after the sign-in service that words it",()=>{
 const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8").replaceAll("\r","");
 const deploy=read("deploy/release/deploy.sh"),init=read("deploy/synthetic/init/identity-init.sh");
 assert.match(deploy,/-e MEDICURIA_IDENTITY_LATE=0 identity-init/);
 assert.match(deploy,/swap "\$\{G_WEB\[@\]\}"\n\[ "\$SIGNIN_LAST" = 0 \] \|\| swap "\$\{G_SIGNIN\[@\]\}"\nidentity_late\n\}/);
 assert.match(init,/access_decisions_v1 module_switch_authority_v1 emergency_access_settings_v1 emergency_access_reviewers_v1 director_stand_in_v1 picked_jobs_v1 access_request_notice_v1; do/);assert.match(init,/MEDICURIA_IDENTITY_LATE:-1/);
 assert.match(read("services/identity/db/restore-order.txt"),/access_decisions_v1\.sql\nmodule_switch_authority_v1\.sql\nemergency_access_settings_v1\.sql\nemergency_access_reviewers_v1\.sql\ndirector_stand_in_v1\.sql\npicked_jobs_v1\.sql\naccess_request_notice_v1\.sql\n$/);
});
