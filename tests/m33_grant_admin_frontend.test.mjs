/**
 * Giving access rights: identity never comes from the request, a profile is only a help to choose rights, and a retry keeps its key.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const ui=read("apps/web/components/identity-and-access/GrantAdminWorkbench.tsx");
const route=read("apps/web/app/api/identity-and-access/grant-admin/[...segments]/route.ts");
test("M33 screens exist in the canonical register and the workbench handles every state, EN/FR",()=>{
 const reg=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(x=>x.module==="M33").map(x=>x.id);
 for(const id of ["M33-S03","M33-S05"]){assert.ok(reg.includes(id));assert.ok(ui.includes(id));}
 for(const s of ["loading","signin","forbidden","error","none:","fr:{","useConfirmDialog","<AccessFrame","confirmRevoke","confirmApprove"])
  assert.ok(ui.includes(s),s);
 const frame=read("apps/web/components/identity-and-access/AccessFrame.tsx");
 for(const s of ["aria-live",'role="status"','kind="loading"','kind="login"','kind="denied"','kind="error"',"screenLabel(screen,lang)","Name not available","Nom non disponible"])assert.ok(frame.includes(s),s);
 assert.ok(!/<nav|aria-current|slice\(0,8\)/.test(ui+frame),"no in-page menu and no identifier fragments");
});
test("route is server-side, CSRF/origin guarded, never reads identity from the request",()=>{
 for(const s of ["opsCheckOrigin","opsCheckCsrf","resolveAdminIdentity","grant_admin_not_configured","rejectUnauthorized:true"])
  assert.ok(route.includes(s),s);
 assert.ok(!/adminId\s*:\s*body|body\.adminId/.test(route));
});
test("the role profile picker fills the permissions and never submits a profile in their place",()=>{
 for(const s of ['call<{items:ProfileRow[]}>("GET","profiles")',"profileNote","Hospital role profile","Profil de rôle hospitalier","<optgroup"])assert.ok(ui.includes(s),s);
 const submit=ui.slice(ui.indexOf("const submit="),ui.indexOf("const decide="));
 assert.ok(submit.includes("f.perms.split")&&!submit.includes("profile"));
});
test("SY-12: a retried M33 action reuses its key until a success or a definite refusal",async()=>{
 const {call}=await import("../apps/web/lib/identity-and-access/client.ts");
 const keys=[];let answer=[];
 globalThis.fetch=async(_url,init)=>{keys.push(init.headers["Idempotency-Key"]);const [status,body]=answer.shift();
  return {ok:status<300,status,json:async()=>body};};
 const body={actorId:"a",reason:"x".repeat(6)};
 answer=[[503,{}],[200,{}],[200,{}]];
 await call("POST","grants/revoke",{body});await call("POST","grants/revoke",{body});
 assert.equal(keys[0],keys[1],"retry after a server failure keeps the key");
 await call("POST","grants/revoke",{body});
 assert.notEqual(keys[2],keys[1],"after a success the same content is a new intent");
 answer=[[422,{error:"invalid"}],[200,{}]];
 await call("POST","grants/revoke",{body});await call("POST","grants/revoke",{body});
 assert.notEqual(keys[4],keys[3],"a definite refusal ends the intent");
 answer=[[200,{}]];
 await call("POST","grants/revoke",{body,key:"caller-key"});
 assert.equal(keys[5],"caller-key");
});

// 22 December 2026: Access reviews drew 500 rows (150 reviews, 150 grants, 200 history lines), each access naming every permission, under a counter of 150.
test("access reviews are read a page at a time, with the number of permissions and the full list one step away",async()=>{
 const {permissionCount,LIST_PAGE}=await import("../apps/web/lib/identity-and-access/admin-it/model.ts");
 const {pageOf}=await import("../apps/web/lib/list-output.ts");
 assert.equal(permissionCount(1),"1 permission");assert.equal(permissionCount(104),"104 permissions");
 const last=pageOf(Array.from({length:150},(_,i)=>i),2,LIST_PAGE);
 assert.deepEqual([last.pages,last.from,last.to,last.rows.length],[3,101,150,50]);
 for(const s of ["rows={grantsAt.rows}","rows={auditAt.rows}","<Pages at={grantsAt} total={grantList.shown.length}","<Pages at={auditAt} total={audit.length}","<details><summary>{permissionCount(g.permissions.length)}</summary>{g.permissions.join"])assert.ok(ui.includes(s),s);
 const register=read("apps/web/components/identity-and-access/admin-it/Register.tsx"),bindings=read("apps/web/lib/identity-and-access/admin-it/bindings/reviews.ts");
 assert.ok(register.includes("at.rows.map(r=>")&&register.includes("<Pages at={at} total={shown.length}"));
 // The file, the paper and the opened record still take the whole text of the whole list.
 assert.ok(register.includes("rows:shown.map(r=>[...cols.map(c=>cell(r,c))"));
 assert.ok(bindings.includes("short:{grant:permissionCount(arr(r.permissions).length)}")&&bindings.includes("grant:arr(r.permissions).map(x=>word(ctx.lang,x)).join"));
});
