// B22: the clinical BFF admission refuses a state-changing request that does not come from the web origin.
// The check is always on; MEDICURIA_REQUIRE_CLINICAL_SAME_ORIGIN only adds the stricter provenance gate on top.
import test from "node:test";
import assert from "node:assert/strict";
import {admission} from "../apps/web/lib/clinical-cell.mjs";

const WEB="https://web.hospital.internal";
const run=async(method,headers,env={})=>{
 let sessions=0;
 const result=await admission(new Request(WEB+"/api/clinical/x",{method,headers}),{env,sessionResolver:async()=>{sessions++;throw new Error("stop");}});
 return {status:result.error.status,code:(await result.error.json()).code,sessions};
};
const denied={status:403,code:"request_provenance_denied",sessions:0};

for(const method of ["POST","PUT","PATCH","DELETE"]){
 test(`${method} without an Origin header is refused before the session is read`,async()=>{
  assert.deepEqual(await run(method,{}),denied);
 });
 test(`${method} from another origin is refused before the session is read`,async()=>{
  assert.deepEqual(await run(method,{origin:"https://attacker.example"}),denied);
 });
 test(`${method} from the web origin goes on to the session check`,async()=>{
  assert.deepEqual(await run(method,{origin:WEB}),{status:401,code:"authentication_required",sessions:1});
 });
}
test("the configured web origin decides, not the address the request arrived on",async()=>{
 const env={MEDICURIA_WEB_PUBLIC_ORIGIN:"https://staff.hospital.example"};
 assert.deepEqual(await run("POST",{origin:WEB},env),denied);
 assert.equal((await run("POST",{origin:"https://staff.hospital.example"},env)).sessions,1);
});
test("a cross-site or same-site fetch is refused even with a matching Origin header",async()=>{
 for(const site of ["cross-site","same-site"])
  assert.deepEqual(await run("POST",{origin:WEB,"sec-fetch-site":site}),denied);
});
test("an unusable configured web origin refuses every write",async()=>{
 assert.deepEqual(await run("POST",{origin:WEB},{MEDICURIA_WEB_PUBLIC_ORIGIN:"not a url"}),denied);
});
test("no environment value switches the check off",async()=>{
 for(const env of [{MEDICURIA_REQUIRE_CLINICAL_SAME_ORIGIN:"0"},{MEDICURIA_REQUIRE_CLINICAL_SAME_ORIGIN:"false"},{NODE_ENV:"test"},{MEDICURIA_RUNTIME_MODE:"synthetic"}])
  assert.deepEqual(await run("POST",{},env),denied);
});
test("reads are not asked for an Origin header",async()=>{
 assert.equal((await run("GET",{})).sessions,1);
});
