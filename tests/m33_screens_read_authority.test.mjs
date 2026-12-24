/**
 * M33 screens: every list read (workforce accounts, clinical privileges, sessions, the history of
 * changes, the emergency access queue and its catalogues) needs a real authority, not just a signed-in
 * member of staff. No database needed: the HTTP core is exercised with a recording service, and the
 * real service with a recording pool.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {handleScreens} from "../apps/web/lib/identity-and-access/screens-http.mjs";
import {createScreensService,SCREENS_ROLE,BG_ROLE} from "../apps/web/lib/identity-and-access/screens-service.mjs";
import {syntheticScreensService} from "../apps/web/lib/synthetic-preview/identity-and-access.mjs";

const cell="11111111-1111-4111-8111-111111111111",facility="22222222-2222-4222-8222-222222222222";
const admin="33333333-3333-4333-8333-333333333333",nurse="44444444-4444-4444-8444-444444444444";
const id=adminId=>({adminId,cell,facility});

// The authorities the write functions already check: m33s_authority (m33_authorities) and bg_assert_authority (bg_authorities).
const SCREENS_CAPS=["ONBOARD","VERIFY","PRIV_REQUEST","PRIV_APPROVE","SESSION_REVOKE","SESSION_VIEW"];
const BG_CAPS=["REQUEST","REVIEW","VIEW"];
// route -> [list function of the service, which authority table, which authorities may read it]
const READS={
 accounts:["listAccounts","screens",["ONBOARD","VERIFY","PRIV_REQUEST"]],
 roles:["listRoles","screens",["ONBOARD","VERIFY"]],
 privileges:["listPrivileges","screens",["PRIV_REQUEST","PRIV_APPROVE"]],
 procedures:["listProcedures","screens",["PRIV_REQUEST","PRIV_APPROVE"]],
 sessions:["listSessions","screens",["SESSION_REVOKE","SESSION_VIEW"]],
 audit:["listAudit","screens",SCREENS_CAPS.filter(c=>c!=="SESSION_VIEW")],// seeing the sessions list does not open the history of account changes
 "break-glass":["listBreakGlass","breakGlass",["REQUEST","REVIEW","VIEW"]],
 "break-glass-eligible":["listBgEligible","breakGlass",["REQUEST","REVIEW"]],
 "break-glass-audit":["readBreakGlassAudit","breakGlass",["REVIEW"]],
};
const LISTS=["listAccounts","listPrivileges","listSessions","listAudit","listBreakGlass","listBgEligible","listProcedures","listRoles","readBreakGlassAudit"];

/** A service that records every call. `screens` and `breakGlass` are what each authority question answers; undefined leaves the question out. */
function recordingService({screens,breakGlass}={}){
 const calls=[],args={};
 const service={};
 for(const name of LISTS)service[name]=async(...a)=>{calls.push(name);args[name]=a;return name==="readBreakGlassAudit"?{chainOk:true,entries:[]}:[{name}];};
 if(screens!==undefined)service.screensAuthority=async identity=>{calls.push("screensAuthority");return typeof screens==="function"?screens(identity):screens;};
 if(breakGlass!==undefined)service.breakGlassAuthority=async identity=>{calls.push("breakGlassAuthority");return typeof breakGlass==="function"?breakGlass(identity):breakGlass;};
 return {service,calls,args};
}
const get=(identity,route,service)=>handleScreens({method:"GET",segments:[route],identity,service});

test("no verified identity: every list is refused and nothing is read",async()=>{
 for(const route of Object.keys(READS)){
  const {service,calls}=recordingService({screens:SCREENS_CAPS,breakGlass:BG_CAPS});
  const r=await get(null,route,service);
  assert.deepEqual([r.status,r.body],[401,{error:"identity_denied"}],route);
  assert.deepEqual(calls,[]);
 }
});

test("ordinary staff with a verified session get 403 on every list and the list is never read",async()=>{
 for(const [route,[fn,table]] of Object.entries(READS)){
  const {service,calls}=recordingService({screens:[],breakGlass:[]});
  const r=await get(id(nurse),route,service);
  assert.deepEqual([r.status,r.body],[403,{error:"authority_denied"}],route);
  assert.deepEqual(calls,[table+"Authority"],route+": only the authority question is asked");
  assert.ok(!calls.includes(fn));
 }
});

test("each list opens only for the authorities that work with it",async()=>{
 for(const [route,[fn,table,allowed]] of Object.entries(READS)){
  for(const cap of table==="screens"?SCREENS_CAPS:BG_CAPS){
   const {service,calls}=recordingService(table==="screens"?{screens:[cap],breakGlass:[]}:{screens:[],breakGlass:[cap]});
   const r=await get(id(admin),route,service);
   if(allowed.includes(cap)){
    assert.equal(r.status,200,route+" with "+cap);
    assert.deepEqual(calls,[table+"Authority",fn],route+" with "+cap);
    if(route==="break-glass-audit")assert.equal(r.body.chainOk,true);else assert.deepEqual(r.body,{items:[{name:fn}]});
   }else{
    assert.deepEqual([r.status,r.body],[403,{error:"authority_denied"}],route+" with "+cap);
    assert.ok(!calls.includes(fn),route+" with "+cap+": the list is never read");
   }
  }
 }
});

test("a person reads their own authorities, never a list with them; without identity or an answer nothing is said",async()=>{
 const none=recordingService({screens:[],breakGlass:[]});
 assert.deepEqual(await get(id(nurse),"my-authorities",none.service),{status:200,body:{screens:[],emergencyAccess:[]}});
 assert.deepEqual(none.calls,["screensAuthority","breakGlassAuthority"]);
 assert.deepEqual((await get(id(admin),"my-authorities",recordingService({screens:["ONBOARD"],breakGlass:["VIEW"]}).service)).body,{screens:["ONBOARD"],emergencyAccess:["VIEW"]});
 assert.equal((await get(null,"my-authorities",none.service)).status,401);
 assert.equal((await get(id(nurse),"my-authorities",recordingService({}).service)).status,403);
});

test("an authority of the other kind opens nothing: an emergency access reviewer reads no accounts, an account administrator reads no emergency access",async()=>{
 for(const [route,[fn,table]] of Object.entries(READS)){
  const {service,calls}=recordingService(table==="screens"?{screens:[],breakGlass:BG_CAPS}:{screens:SCREENS_CAPS,breakGlass:[]});
  const r=await get(id(admin),route,service);
  assert.deepEqual([r.status,r.body],[403,{error:"authority_denied"}],route);
  assert.ok(!calls.includes(fn),route);
 }
});

test("emergency access queue: a reviewer reads the whole queue, a person who may only request it reads their own grants",async()=>{
 const reviewer=recordingService({breakGlass:["REVIEW"]});
 assert.equal((await get(id(admin),"break-glass",reviewer.service)).status,200);
 assert.deepEqual(reviewer.args.listBreakGlass,[id(admin),{everyone:true}]);
 const both=recordingService({breakGlass:["REQUEST","REVIEW"]});
 await get(id(admin),"break-glass",both.service);
 assert.deepEqual(both.args.listBreakGlass,[id(admin),{everyone:true}]);
 const requester=recordingService({breakGlass:["REQUEST"]});
 assert.equal((await get(id(nurse),"break-glass",requester.service)).status,200);
 assert.deepEqual(requester.args.listBreakGlass,[id(nurse),{everyone:false}]);
});

test("denied by default: a service without the authority question, or one that does not answer a list of names, reads nothing",async()=>{
 for(const answer of [undefined,null,true,"ONBOARD",{ONBOARD:true},()=>undefined,()=>true,()=>"VERIFY"]){
  const {service,calls}=recordingService({screens:answer,breakGlass:answer});
  for(const route of ["accounts","break-glass"]){
   const r=await get(id(admin),route,service);
   assert.deepEqual([r.status,r.body],[403,{error:"authority_denied"}],route+" "+String(answer));
  }
  assert.ok(!calls.includes("listAccounts")&&!calls.includes("listBreakGlass"));
 }
 const failing=recordingService({screens:()=>{throw new Error("db down");}});
 const r=await get(id(admin),"accounts",failing.service);
 assert.equal(r.status,503,"a failed check is not a pass");
 assert.ok(!failing.calls.includes("listAccounts"));
});

test("an unknown address is still 404 and asks no authority question; actions are still decided by the database",async()=>{
 const {service,calls}=recordingService({screens:[],breakGlass:[]});
 assert.deepEqual(await get(id(nurse),"nope",service),{status:404,body:{error:"route_denied"}});
 assert.deepEqual(calls,[]);
 service.revokeBreakGlass=async()=>{calls.push("revokeBreakGlass");return {revoked:true};};
 const r=await handleScreens({method:"POST",segments:["break-glass","55555555-5555-4555-8555-555555555555","revoke"],body:{},identity:id(nurse),service});
 assert.equal(r.status,200);
 assert.deepEqual(calls,["revokeBreakGlass"]);
});

/** A pool that records every statement and answers the authority tables with the given row. */
function recordingPool(row){
 const seen=[];
 return {seen,connect:async()=>({release(){},query:async(sql,params)=>{
  seen.push([String(sql),params]);
  return /m33_authorities|bg_authorities/.test(sql)&&row?{rows:[row]}:{rows:[]};
 }})};
}

test("the data service asks the database for this person's active, unexpired authority in this facility",async()=>{
 const none=recordingPool(null);
 assert.deepEqual(await createScreensService({pool:none}).screensAuthority(id(nurse)),[]);
 assert.deepEqual(await createScreensService({pool:none}).breakGlassAuthority(id(nurse)),[]);

 const some=recordingPool({can_onboard:true,can_verify:false,can_request_privilege:true,can_approve_privilege:false,can_revoke_session:true});
 assert.deepEqual(await createScreensService({pool:some}).screensAuthority(id(admin)),["ONBOARD","PRIV_REQUEST","SESSION_REVOKE"]);
 const [sql,params]=some.seen.find(([s])=>/m33_authorities/.test(s));
 assert.deepEqual(params,[cell,facility,admin]);
 for(const needle of ["cell_id=$1","facility_id=$2","admin_id=$3","a.active","valid_until>clock_timestamp()"])assert.ok(sql.includes(needle),needle);
 assert.ok(some.seen.some(([s])=>s==="SET LOCAL ROLE "+SCREENS_ROLE),"restricted role, row-level security applies");

 const bg=recordingPool({can_request:false,can_review:true});
 assert.deepEqual(await createScreensService({pool:bg}).breakGlassAuthority(id(admin)),["REVIEW"]);
 const [bgSql,bgParams]=bg.seen.find(([s])=>/bg_authorities/.test(s));
 assert.deepEqual(bgParams,[cell,facility,admin]);
 for(const needle of ["cell_id=$1","facility_id=$2","actor_id=$3","a.active","valid_until>clock_timestamp()"])assert.ok(bgSql.includes(needle),needle);
 assert.ok(bg.seen.some(([s])=>s==="SET LOCAL ROLE "+BG_ROLE));

 // Only an exact true counts: a truthy value that is not true grants nothing.
 const odd=recordingPool({can_request:"t",can_review:1});
 assert.deepEqual(await createScreensService({pool:odd}).breakGlassAuthority(id(admin)),[]);
 await assert.rejects(()=>createScreensService({pool:some}).screensAuthority({adminId:"x",cell,facility}),/identity_denied/);
 await assert.rejects(()=>createScreensService({pool:some}).breakGlassAuthority({adminId:"x",cell,facility}),/identity_denied/);
});

test("the emergency access queue is limited to the person's own grants unless the whole queue is asked for",async()=>{
 const queue=async options=>{
  const pool=recordingPool(null);
  await createScreensService({pool}).listBreakGlass(id(nurse),...(options?[options]:[]));
  return pool.seen.find(([s])=>/break_glass_review_queue/.test(s));
 };
 for(const options of [undefined,{},{everyone:false},{everyone:"yes"},{everyone:1}]){
  const [sql,params]=await queue(options);
  assert.ok(sql.includes("facility_id=$1")&&sql.includes("actor_id=$3"),"own grants only");
  assert.deepEqual(params,[facility,false,nurse],JSON.stringify(options));
 }
 const [,params]=await queue({everyone:true});
 assert.deepEqual(params,[facility,true,nurse]);
});

test("the in-process preview service still answers the authority questions, so the preview keeps working",async()=>{
 const service=syntheticScreensService();
 for(const route of Object.keys(READS))assert.equal((await get(id(admin),route,service)).status,200,route);
});

test("the emergency access page does not ask for the history of account changes, which it does not show",()=>{
 const ui=readFileSync("apps/web/components/identity-and-access/ScreensWorkbench.tsx","utf8");
 assert.equal((ui.match(/"GET","audit"/g)||[]).length,1,"the history is read in one place");
 assert.ok(ui.includes('const withAudit=screen!=="M33-S07"'),"not on the emergency access page");
 assert.ok(ui.includes('if(withAudit)reqs.push(call<{items:Row[]}>("GET","audit",{base:SCREENS}))'),"read only where it is shown");
});
