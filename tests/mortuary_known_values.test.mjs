/** Mortuary: what the register already knows (the body, the release) is not typed a second time; the recipient, the witness and the belongings always are. */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const {MORTUARY}=await import("../apps/web/components/drawn-support/register/connect-mortuary.ts");
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
let kinds={};
globalThis.fetch=async url=>{
 const u=new URL(String(url),"https://local.test"),k=u.searchParams.get("kind");
 if(u.pathname.endsWith("/registers"))return kinds[k]===null?Response.json({error:"operations_unavailable"},{status:503}):Response.json(kinds[k]??[]);
 return Response.json([]);
};
const rec=(n,o={})=>({recordId:"id-"+n,recordRef:"MIN-0000000"+n,version:1,status:"DONE",createdAt:"2026-12-25T08:00:00Z",fields:{},...o});
test("bodies without a place wait first on the move page; a moving, placed or departed body does not",async()=>{
 kinds={INTAKE:[rec(1,{fields:{name:"Ana"}}),rec(2,{fields:{name:"Bea"},storagePlace:"Bay 2"}),rec(3,{fields:{name:"Cid"},handedOverAt:"2026-12-25T09:00:00Z"}),rec(4,{fields:{name:"Dan"}}),rec(5,{status:"NEW",fields:{name:"Eve"}})],
  MOVE:[rec(8,{recordRef:"CUS-1",status:"PENDING",intakeRef:"MIN-00000004",fields:{name:"Dan"}})]};
 const r=await MORTUARY.storage.read();
 assert.deepEqual(r.rows.map(x=>[x.id,x.st]),[["MIN-00000001","NEW"],["CUS-1","PENDING"]]);
 assert.deepEqual(r.ctx.fill,{"id-1":{f0:"Ana"}});assert.deepEqual(r.ctx.choices.f0.list.map(x=>x.v),["Ana","Bea","Dan"]);
});
test("a body without a name, or two with the same name, are chosen by their mortuary number",async()=>{
 kinds={INTAKE:[rec(1,{fields:{name:"Ana"}}),rec(2,{fields:{},identifiedName:"ana"}),rec(3)]};
 assert.deepEqual((await MORTUARY.release.read()).ctx.choices.f0.list.map(x=>x.v),["MIN-00000001","MIN-00000002","MIN-00000003"]);
 kinds={INTAKE:null};assert.equal((await MORTUARY.release.read()).ctx.choices.f0.list,null,"not read is said, never shown as nobody");
});
test("an authorised release waits for its handover, once; recipient, witness and belongings stay empty and no step is offered on it",async()=>{
 const rel=(n,o)=>rec(n,{recordRef:"REL-"+n,status:"OK",fields:{name:"Ana",claimant:"Marie",relationship:"Sister"},...o});
 kinds={RELEASE:[rel(1),rel(2,{status:"PROGRESS"}),rel(3)],HANDOVER:[rec(9,{recordRef:"HND-9",status:"NEW",fields:{name:"Ana",releaseReference:"REL-3"}})]};
 const r=await MORTUARY.handover.read();
 assert.deepEqual(r.rows.map(x=>x.id),["REL-1","HND-9"]);assert.deepEqual(r.ctx.fill,{"id-1":{f0:"Ana",f1:"REL-1"}});
 assert.equal(r.rows[0].v.f2,"");assert.equal(r.rows[0].facts[0][1],"Marie · Sister");
 assert.deepEqual(r.rows.map(x=>MORTUARY.handover.offers(x,"a0")),[false,true]);
});
test("a colleague who is in no clinical register is still named, from the names of the staff; a failed read shows the short reference",async()=>{
 const {staffNames,nameOf,personOf}=await import("../apps/web/components/drawn-support/register/staff-names.ts"),{clearRequestCache}=await import("../apps/web/lib/request-cache.mjs");
 const before=globalThis.fetch,id="7984ddf6-0000-4000-8000-000000000001",dr="7984ddf6-0000-4000-8000-000000000002";let hr=true;
 globalThis.fetch=async url=>String(url).includes("/api/hr/")?(hr?Response.json({items:[{id:"s",userRef:id,displayName:"Bonaventure Ndi"},{id:"t",userRef:dr,displayName:"Old name"},{id:"u",userRef:null,displayName:"No account"}]}):Response.json({error:"x"},{status:503})):Response.json({practitioners:[{practitionerId:dr,displayName:"Dr Ama"}]});
 try{let n=await staffNames();assert.deepEqual([nameOf(n,id.toUpperCase()),nameOf(n,dr)],["Bonaventure Ndi","Dr Ama"]);
  clearRequestCache();hr=false;n=await staffNames();assert.deepEqual([nameOf(n,id),nameOf(n,dr)],["7984DDF6","Dr Ama"]);
  assert.deepEqual([personOf(n,id),personOf(n,dr),personOf(n,null)],[{en:"Name not shown",fr:"Nom non affiché"},"Dr Ama",""],"a history says it in words, never a code");}finally{globalThis.fetch=before;}
});

test("a release names a death the ward sent: the mortuary's own list is enough, without the right to the full register",async()=>{
 const before=globalThis.fetch,dc="0a1b2c3d-1111-4222-8333-444455556666",form={f0:"Ana",f1:"Marie",f2:"Sister",f3:"ID 1",f4:"0A1B2C3D",f5:"",f6:""};
 let sent=200,posted=null;
 globalThis.fetch=async(url,init)=>{
  const u=String(url);
  if(u.includes("sent-to-mortuary"))return sent===200?Response.json({items:[{confirmationId:dc}],notShown:0}):Response.json({error:"beds_unavailable"},{status:sent});
  if(u.includes("death-confirmations"))return Response.json({error:"access_denied"},{status:403});
  posted=JSON.parse(init.body);return Response.json({});
 };
 try{
  assert.equal((await MORTUARY.release.create(form)).ok,true);assert.equal(posted.deathConfirmationRef,dc);posted=null;
  assert.equal((await MORTUARY.release.create({...form,f4:"ffffffff"})).error,"death_confirmation_not_found");
  sent=503;assert.equal((await MORTUARY.release.create(form)).error,"death_confirmation_unavailable");
  assert.equal(posted,null,"nothing is saved without the link");
 }finally{globalThis.fetch=before;}
});
test("a part that is not read is said; a read with no answer is asked once more; a list of another job is no fault",async()=>{
 const before=globalThis.fetch;let asked=0,wake=1,due=403;
 globalThis.fetch=async url=>{
  const u=String(url);
  if(u.includes("/registers"))return ++asked<=wake?Response.json({error:"operations_unavailable"},{status:503}):Response.json([]);
  if(u.includes("sent-to-mortuary"))return Response.json({error:"access_denied"},{status:due});
  return Response.json([]);
 };
 try{
  const ok=await MORTUARY.mintake.read();assert.equal(asked,2);assert.equal(ok.phase,"ready");assert.equal(ok.warn,undefined);
  asked=0;wake=9;const part=await MORTUARY.mintake.read();assert.equal(part.phase,"ready");assert.match(part.warn.fr,/peuvent manquer/);assert.equal(part.cut,true);
 }finally{globalThis.fetch=before;}
});
test("a meal list closed for a missing approval says who puts it right",async()=>{
 const {setupWords}=await import("../apps/web/lib/support-clinics/setup-words.ts");
 assert.match(setupWords("setting_not_approved").en,/director or an administrator/);assert.match(setupWords("setting_not_approved").fr,/directeur/);
 assert.equal(setupWords("nutrition_unavailable"),undefined);
});
