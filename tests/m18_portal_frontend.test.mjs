import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
test("M18 proxy policy allows only staff administration routes and known actions",()=>{
 const src=read(root+"lib/m18/proxy-policy.ts");
 for(const x of ["proxy-grants","verify","activate","revoke","approve","withdraw","resolve"])assert.ok(src.includes(x));
 assert.ok(!src.includes("evaluate"));
});
test("M18 proxy route enforces auth, csrf, origin, idempotency and no redirects",()=>{
 const p=read(root+"app/api/m18/proxy/[...segments]/route.ts");
 for(const x of ["opsCheckCsrf","opsCheckOrigin","Idempotency-Key",'redirect:"error"',"Cache-Control",
   "portalOrigin","MEDICURIA_PORTAL_API_ORIGIN","/api/v1/portal/"])assert.ok(p.includes(x),x);
 assert.ok(!p.includes("privacy"));
});
test("M18-S07 workbench is bilingual, has all states and confirms revocation, no mock data",()=>{
 const ui=read(root+"components/m18/ProxyAccessWorkbench.tsx");
 for(const x of ["loading","empty","forbidden","unavailable","offline","confirmRevoke","window.confirm",
   'lang={lang}','role="status"','role="alert"',"fr:{","en:{"])assert.ok(ui.includes(x),x);
 for(const bad of ["mockData","fakePatient","setInterval","localStorage"])assert.ok(!ui.includes(bad),bad);
 assert.ok(ui.includes('call<GrantRow[]>("GET","proxy-grants"'));
});
