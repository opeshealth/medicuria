/**
 * The resuscitation record: only its fixed addresses and fields pass, a write from another site is refused, and the route and the API
 * contract name the same paths.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resuscitationUpstream,parseResuscitationCommand,resuscitation} from "../apps/web/lib/emergency-resuscitation.mjs";

const c="11111111-1111-4111-8111-111111111111",p="22222222-2222-4222-8222-222222222222",cmd="33333333-3333-4333-8333-333333333333";

test("the resuscitation BFF reaches only its fixed paths",()=>{
 assert.deepEqual(resuscitationUpstream("GET",["resuscitations"],""),{path:"/api/v1/triage/emergency/resuscitations",write:false});
 assert.deepEqual(resuscitationUpstream("GET",["files",c,"resuscitation"],""),{path:"/api/v1/triage/emergency/files/"+c+"/resuscitation",write:false});
 assert.equal(resuscitationUpstream("POST",["files",c,"resuscitation"],"").action,"start");
 assert.equal(resuscitationUpstream("POST",["files",c,"resuscitation","entries"],"").path,"/api/v1/triage/emergency/files/"+c+"/resuscitation/entries");
 assert.equal(resuscitationUpstream("POST",["files",c,"resuscitation","end"],"").action,"end");
 assert.equal(resuscitationUpstream("GET",["files",c,"resuscitation","entries"],""),null,"entries are written, not read");
 assert.equal(resuscitationUpstream("POST",["resuscitations"],""),null);
 assert.equal(resuscitationUpstream("GET",["files","AAAAAAAA-1111-4111-8111-BBBBBBBBBBBB","resuscitation"],""),null);
 assert.equal(resuscitationUpstream("GET",["files","..","resuscitation"],""),null);
 assert.equal(resuscitationUpstream("GET",["resuscitations"],"x=1"),null,"no query");
 assert.equal(resuscitationUpstream("DELETE",["files",c,"resuscitation"],""),null,"nothing is deleted");
});

test("only the allowlisted members of each command pass",()=>{
 assert.deepEqual(parseResuscitationCommand("start",{commandId:cmd,patientId:p,leaderStaffId:"self"}),{commandId:cmd,patientId:p,leaderStaffId:"self"});
 assert.equal(parseResuscitationCommand("start",{commandId:cmd,patientId:p,leaderStaffId:"self",tenantId:p}),null,"scope members refused");
 assert.equal(parseResuscitationCommand("start",{commandId:cmd,patientId:"x",leaderStaffId:"self"}),null);
 assert.deepEqual(parseResuscitationCommand("entries",{commandId:cmd,kind:"CIRCULATION",note:"  CPR cycle 2, shock 200 J "}),{commandId:cmd,kind:"CIRCULATION",note:"CPR cycle 2, shock 200 J"});
 assert.equal(parseResuscitationCommand("entries",{commandId:cmd,kind:"SHOCK",note:"x"}),null,"unknown kind");
 assert.equal(parseResuscitationCommand("entries",{commandId:cmd,kind:"OTHER",note:"   "}),null,"empty note");
 assert.equal(parseResuscitationCommand("entries",{commandId:cmd,kind:"OTHER",note:"x".repeat(1001)}),null,"note too long");
 assert.equal(parseResuscitationCommand("entries",{commandId:cmd,kind:"OTHER",note:"a\u0000b"}),null,"control character");
 assert.deepEqual(parseResuscitationCommand("end",{commandId:cmd,result:"DIED"}),{commandId:cmd,result:"DIED"});
 assert.equal(parseResuscitationCommand("end",{commandId:cmd,result:"UNKNOWN"}),null);
 assert.equal(parseResuscitationCommand("end",{commandId:"not-a-uuid",result:"DIED"}),null);
});

test("a write from another origin is refused before anything is read",async()=>{
 const r=await resuscitation(new Request("https://app.example.test/api/clinical/triage/emergency/files/"+c+"/resuscitation/end",{method:"POST",
  headers:{origin:"https://evil.example.test","content-type":"application/json"},body:JSON.stringify({commandId:cmd,result:"DIED"})}),["files",c,"resuscitation","end"],
  {env:{MEDICURIA_WEB_PUBLIC_ORIGIN:"https://app.example.test"}});
 assert.equal(r.status,403);
});

test("the route and the contract name the same paths",()=>{
 const contract=readFileSync(new URL("../contracts/openapi/medicuria-m03-emergency-resuscitation-v1.yaml",import.meta.url),"utf8");
 for(const path of ["/triage/emergency/resuscitations:","/triage/emergency/files/{caseId}/resuscitation:","/triage/emergency/files/{caseId}/resuscitation/entries:","/triage/emergency/files/{caseId}/resuscitation/end:"])
  assert.ok(contract.includes(path),path);
});
