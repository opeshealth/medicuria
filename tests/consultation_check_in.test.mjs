/**
 * Check-in by QR code: only the point's token is remembered during sign-in, and a check-in that failed is never shown as done.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {checkInPath,pointToken} from "../apps/web/lib/check-in/return.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const token="A".repeat(41)+"_-";

test("only a point token can be remembered for the return after sign-in",()=>{
 assert.equal(checkInPath(token),"/check-in?point="+token);
 for(const bad of [undefined,null,"","https://evil.example","//evil.example",token+"x",token.slice(1),"../"+token.slice(3),[token]]){
  assert.equal(pointToken(bad),null);assert.equal(checkInPath(bad),null);
 }
});

test("check-in page holds no patient data on the server and never claims a failed check-in succeeded",()=>{
 const page=read("apps/web/app/check-in/page.tsx"),ui=read("apps/web/components/check-in/CheckIn.tsx");
 assert.ok(!page.includes("fetch("));assert.ok(page.includes('referrer:"no-referrer"'));
 assert.ok(ui.includes('const BASE="/api/clinical/triage/consultation"'));
 assert.ok(ui.includes("csrfHeader()"));
 assert.ok(!/source:"REGISTRATION"[^}]*paymentState/.test(ui));
 assert.ok(ui.includes("if(r.data.entryId)setDone("));
 assert.ok(ui.includes("else setHeld("));
 const callback=read("apps/web/app/api/operations/auth/callback/route.ts");
 assert.ok(callback.includes("checkInPath(request.cookies.get(CHECKIN_RETURN_COOKIE)?.value)"));
});
