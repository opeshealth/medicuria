import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const ui=read("apps/web/components/m33/GrantAdminWorkbench.tsx");
const route=read("apps/web/app/api/m33/grant-admin/[...segments]/route.ts");
test("M33 screens exist in the canonical register and the workbench handles every state, EN/FR",()=>{
 const reg=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(x=>x.module==="M33").map(x=>x.id);
 for(const id of ["M33-S03","M33-S05"]){assert.ok(reg.includes(id));assert.ok(ui.includes(id));}
 for(const s of ["loading","signin","forbidden","error","none:","fr:{","useConfirmDialog","<AccessFrame","confirmRevoke","confirmApprove"])
  assert.ok(ui.includes(s),s);
 const frame=read("apps/web/components/m33/AccessFrame.tsx");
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
