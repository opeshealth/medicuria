/**
 * The hospital's list of triage stations: one bad entry rejects the list, and an empty one means not configured.
 * Needs no database, browser or running service.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {DEFAULT_STATION,parseTriageStations,readTriageStations} from "../apps/web/lib/triage-stations.mjs";

const A="a1f0c3d2-0001-4a00-8a00-000000000001",B="a1f0c3d2-0002-4a00-8a00-000000000002";
const WEB="https://web.hospital.internal",CELL="https://cell.hospital.internal";
const staff={actorId:"11111111-1111-4111-8111-111111111111",tenantId:"22222222-2222-4222-8222-222222222222",facilityId:"33333333-3333-4333-8333-333333333333"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const resolver=caps=>async()=>({...staff,capabilities:caps,bearer:"b".repeat(40),sessionExpiresAt:Date.now()+60000});
const fetcher=async()=>json({facilityId:staff.facilityId,revision:1});
const read=(caps,value)=>readTriageStations(new Request(WEB+"/api/clinical/triage/stations"),{env:{MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_TRUSTED_CELL_ORIGIN:CELL,MEDICURIA_M03_TRIAGE_STATIONS:value},fetcher,sessionResolver:resolver(caps)});

test("parses a valid list with names in both languages",()=>{
 const r=parseTriageStations(` ${A.toUpperCase()}|Main triage|Triage principal ; ${B}|Paediatric triage|Triage pédiatrique;`);
 assert.deepEqual(r,{configured:true,stations:[{id:A,nameEn:"Main triage",nameFr:"Triage principal",active:true},{id:B,nameEn:"Paediatric triage",nameFr:"Triage pédiatrique",active:true}]});
});
test("unset or blank means not configured",()=>{
 for(const v of [undefined,""," "])assert.deepEqual(parseTriageStations(v),{configured:false,stations:[]});
});
test("any malformed entry rejects the whole list",()=>{
 for(const v of [`${A}|Main`,`not-a-uuid|A|B`,`${A}|A|B;${A}|C|D`,`${A}||B`,`${A}|A|B|C`,`${A}|<script>|B`,";;",`${A}|${"x".repeat(81)}|B`])
  assert.equal(parseTriageStations(v).invalid,true,v);
});
test("route needs triage:read and returns the configured list",async()=>{
 assert.equal((await read(["patient:view"],`${A}|Main triage|Triage principal`)).status,404);
 const r=await read(["triage:read"],`${A}|Main triage|Triage principal`);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{configured:true,stations:[{id:A,nameEn:"Main triage",nameFr:"Triage principal",active:true}]});
});
test("route reports not configured and fails closed on a bad value",async()=>{
 assert.deepEqual(await (await read(["triage:read"],undefined)).json(),{configured:false,stations:[DEFAULT_STATION]},"a new hospital can use the triage queue before it names its stations");
 assert.equal((await read(["triage:read"],"junk")).status,503);
});
test("route refuses without a session",async()=>{
 const r=await readTriageStations(new Request(WEB+"/x"),{env:{MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_TRUSTED_CELL_ORIGIN:CELL},fetcher,sessionResolver:async()=>{throw new Error("no");}});
 assert.equal(r.status,401);
});
