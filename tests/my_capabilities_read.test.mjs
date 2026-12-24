/**
 * A person can read their own rights and nobody else's; without a session nothing is asked.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {readMyCapabilities} from "../apps/web/lib/clinical-cell.mjs";

const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",facility="33333333-3333-4333-8333-333333333333";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://cell.medicuria-clinical.org/"};
const now=Date.now();
const session=caps=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:"VerifiedOpaqueToken1234567890",
 issuedAt:now-2000,expiresAt:now+900000,capabilities:caps},{env,now});
const req=cookie=>new Request("https://app.medicuria-clinical.org/api/clinical/my-capabilities",{headers:cookie?{cookie:STAFF_COOKIE+"="+cookie,Accept:"application/json"}:{Accept:"application/json"}});
const fetcher=url=>Promise.resolve(new Response(JSON.stringify(url.endsWith("/api/v1/facility/context")?{facilityId:facility,revision:1}:{}),{status:200,headers:{"content-type":"application/json"}}));

test("returns only the caller's own capabilities, sorted",async()=>{
 const r=await readMyCapabilities(req(session(["medication:prescribe","facility:view","lab:order"])),{env,fetcher});
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{capabilities:["facility:view","lab:order","medication:prescribe"]});
});
test("no session is refused before any backend call",async()=>{
 let calls=0;
 const r=await readMyCapabilities(req(null),{env,fetcher:u=>{calls++;return fetcher(u);}});
 assert.equal(r.status,401);assert.equal(calls,0);
});
