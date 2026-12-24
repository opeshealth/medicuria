/**
 * A stored receipt is shown exactly as recorded, not cached and without scripts. Without a session, from another site or for another
 * document it is refused.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {storedPrint,printDocumentSrc} from "../apps/web/lib/billing-and-cashier/stored-print.mjs";

const documentId="33333333-3333-4333-8333-333333333333";
const request=(site="same-origin")=>new Request("https://hospital.test/x",{headers:site?{"sec-fetch-site":site}:{}});
function deps(status,body,bearer={ok:true,token:"t"}){
 const calls=[];
 return {calls,apiOrigin:"https://operations.internal",bearer:async()=>bearer,fetch:async(url,init)=>{calls.push([String(url),init]);return new Response(JSON.stringify(body),{status});}};
}
test("a recorded M19 receipt is served as stored, uncached, and cannot run a script",async()=>{
 const html="<!doctype html><article>reçu</article>",d=deps(200,{documentId,html});
 const r=await storedPrint(request(),{documentId},d);
 assert.equal(r.status,200);assert.equal(await r.text(),html);
 assert.match(r.headers.get("cache-control"),/no-store/);assert.equal(r.headers.get("x-content-type-options"),"nosniff");
 const csp=r.headers.get("content-security-policy");
 assert.match(csp,/^default-src 'none';/);assert.match(csp,/; sandbox allow-same-origin allow-modals$/);assert.doesNotMatch(csp,/script-src|allow-scripts/);
 assert.equal(d.calls[0][0],"https://operations.internal/api/v1/operations/M19/billing/print/documents/"+documentId);
 assert.equal(printDocumentSrc(documentId),"/api/operations/billing-and-cashier/print-documents/"+documentId);
});
test("no session, another site, a malformed id or an answer for another document is refused without HTML",async()=>{
 const ask=async(id,d,site)=>{const r=await storedPrint(request(site),{documentId:id},d);return [r.status,r.headers.get("content-type").split(";")[0]];};
 assert.deepEqual(await ask(documentId,deps(200,{documentId,html:"x"},{ok:false,status:401,error:"identity_denied"})),[401,"application/json"]);
 const none=deps(200,{documentId,html:"x"});
 assert.equal((await ask(documentId,none,"cross-site"))[0],403);assert.equal((await ask("../x",none))[0],404);assert.equal(none.calls.length,0);
 assert.deepEqual(await ask(documentId,deps(200,{documentId:"44444444-4444-4444-8444-444444444444",html:"x"})),[503,"application/json"]);
 assert.equal((await ask(documentId,deps(403,{error:"forbidden"})))[0],403);
});
