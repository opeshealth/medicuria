/**
 * Set-up of consultation points: the QR address, the limits of each field, and a failed read that is never shown as an empty list.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {badField,checkInUrl,readPoints,request} from "../apps/web/lib/consultation/admin.ts";

const token="a".repeat(43);
test("the QR address uses only the configured https origin and a well-formed token",()=>{
 assert.equal(checkInUrl("https://hospital.test:13443",token),"https://hospital.test:13443/check-in?point="+token);
 for(const [origin,t] of [[null,token],["http://hospital.test",token],["https://hospital.test/x",token],["https://hospital.test",null],["https://hospital.test","short"]])
  assert.equal(checkInUrl(origin,t),null);
});
test("point fields follow the API limits",()=>{
 const good={code:"OPD_1",nameEn:"Room 1",nameFr:"Salle 1",department:""};
 assert.equal(badField(good,true),null);
 assert.equal(badField({...good,code:"1x"},true),"code");
 assert.equal(badField({...good,code:""},false),null);
 assert.equal(badField({...good,nameFr:" "},true),"nameFr");
 assert.equal(badField({...good,department:"<b>"},true),"department");
});
test("a failed or malformed read is a failure, never an empty list",async()=>{
 const answer=(status,body)=>async()=>new Response(body,{status});
 assert.deepEqual(await request("/x",undefined,answer(403,'{"error":"permission_denied"}')),{ok:false,status:403,code:"permission_denied"});
 assert.equal((await request("/x",undefined,answer(200,"not json"))).ok,false);
 assert.equal(readPoints({}),null);
 assert.deepEqual(readPoints({canManage:false,points:[]}),{canManage:false,points:[]});
});
