// A new hospital with slow, missing or switched-off parts: the administrator's pages say what is missing and go on, and a lost read is asked again.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const web=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const shared=web("lib/identity-and-access/admin-it/bindings/shared.ts");
const block=shared.slice(shared.indexOf("const NOT_HERE="),shared.indexOf("export const fromThrown="));
const {fromStatus,fromKind}=await import("data:text/javascript,"+encodeURIComponent('const s=v=>v==null?"":String(v);\n'+stripTypeScriptTypes(block)));
const network=on=>Object.defineProperty(globalThis,"navigator",{value:{onLine:on},configurable:true});

test("a part that is not switched on is no fault, and a gateway that fails is",()=>{
 network(true);
 for(const code of ["module_not_authorized","cell_not_integrated","devices_not_configured","gate_closed"])assert.equal(fromStatus(503,code).kind,"off",code);
 for(const code of ["gateway_unavailable","m36_unavailable"])assert.equal(fromStatus(503,code).kind,"error",code);
 assert.equal(fromKind({kind:"unavailable",status:503,code:"module_not_authorized"}).kind,"off");
 assert.deepEqual([fromStatus(401,"x").kind,fromStatus(403,"x").kind],["signin","forbidden"]);
});
test("only a device without network is called offline, never a slow service",()=>{
 network(true);assert.equal(fromStatus(0,"unavailable").kind,"error");
 network(false);assert.equal(fromStatus(0,"unavailable").kind,"offline");
 network(true);assert.equal(fromStatus(0,"offline").kind,"offline");
});
test("a second list that did not answer is named, not passed over",()=>{
 for(const f of ["devices","roles"])assert.match(web("lib/identity-and-access/admin-it/bindings/"+f+".ts"),/missing:\w+(?:\.ok)?\?undefined:\["/,f);
 assert.match(web("lib/identity-and-access/admin-it/bindings/with-steps.ts"),/missing:base\.missing/);
 assert.match(web("components/identity-and-access/admin-it/Register.tsx"),/bi\(data\.reads\[page\]\.missing,lang\)/);
});
test("a failed read is asked again by itself, and a part that is not installed never turns the approvals red",()=>{
 assert.match(web("components/reliability/ui.tsx"),/phase\.current!=="ready"&&!lost\.current/);
 assert.match(web("components/facility-configuration/SettingsRegister.tsx"),/load\(url,true,true\)/);
 assert.match(web("components/facility-configuration/AwaitingApproval.tsx"),/r\?\.state==="failed"&&!r\.off/);
});
