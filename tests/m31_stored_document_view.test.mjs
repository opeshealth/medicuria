/**
 * A stored document is shown unchanged, not cached and without scripts. A wrong session, site or reference gets no page.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {storedView} from "../apps/web/lib/forms-and-documents/stored-view.mjs";

const itemId="11111111-1111-4111-8111-111111111111",printId="22222222-2222-4222-8222-222222222222",digest="a".repeat(64);
const request=(site="same-origin")=>new Request("https://hospital.test/x",{headers:site?{"sec-fetch-site":site}:{}});
function deps(status,body,bearer={ok:true,token:"t"}){
 const calls=[];
 return {calls,apiOrigin:"https://operations.internal",bearer:async()=>bearer,fetch:async(url,init)=>{calls.push([String(url),init]);return new Response(typeof body==="string"?body:JSON.stringify(body),{status});}};
}
test("a stored document is served unchanged, never cached, never sniffed, and cannot run a script",async()=>{
 const html='<article lang="fr"><script>x</script>é</article>',d=deps(200,{itemId,contentDigest:digest,language:"fr",html});
 const r=await storedView(request(),{itemId,view:"renditions",ref:digest},d);
 assert.equal(r.status,200);assert.equal(await r.text(),html);
 assert.equal(r.headers.get("content-type"),"text/html; charset=utf-8");assert.match(r.headers.get("cache-control"),/no-store/);assert.equal(r.headers.get("x-content-type-options"),"nosniff");
 const csp=r.headers.get("content-security-policy");
 assert.match(csp,/^default-src 'none';/);assert.match(csp,/; sandbox$/);assert.doesNotMatch(csp,/script-src|allow-scripts/);
 assert.equal(d.calls[0][0],"https://operations.internal/api/v1/operations/M31/documents/"+itemId+"/renditions/"+digest);assert.equal(d.calls[0][1].headers.Authorization,"Bearer t");
});
test("a recorded print may open the print window but still runs no script",async()=>{
 const r=await storedView(request(),{itemId,view:"print-releases",ref:printId},deps(200,{itemId,printId,html:"<!doctype html>"}));
 assert.match(r.headers.get("content-security-policy"),/; sandbox allow-same-origin allow-modals$/);
});
test("no session, another site, a malformed reference or an answer for something else is refused without HTML",async()=>{
 const ask=async(params,d,site)=>{const r=await storedView(request(site),{itemId,view:"renditions",ref:digest,...params},d);return [r.status,r.headers.get("content-type").split(";")[0],(await r.json()).error];};
 const good={itemId,contentDigest:digest,html:"x"};
 assert.deepEqual(await ask({},deps(200,good,{ok:false,status:401,error:"identity_denied"})),[401,"application/json","identity_denied"]);
 const none=deps(200,good);
 assert.equal((await ask({},none,"cross-site"))[0],403);assert.equal((await ask({view:"content"},none))[0],404);assert.equal((await ask({view:"constructor"},none))[0],404);
 assert.equal((await ask({ref:"../x"},none))[0],404);assert.equal((await ask({itemId:"x"},none))[0],404);assert.equal(none.calls.length,0);
 assert.deepEqual(await ask({},deps(403,{error:"capability_denied"})),[403,"application/json","capability_denied"]);
 assert.equal((await ask({},deps(500,{error:"x"})))[0],503);assert.equal((await ask({},deps(200,"<p>")))[0],503);
 assert.equal((await ask({},deps(200,{...good,contentDigest:"b".repeat(64)})))[2],"operations_protocol_error");
});
