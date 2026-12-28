// Executes the real operations proxy route with stubbed identity and upstream, so a path limit or allow-list regression shows up as behaviour, not as source text.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";

const uuidA="11111111-1111-4111-8111-111111111111",uuidB="22222222-2222-4222-8222-222222222222";
const stub=code=>"data:text/javascript,"+encodeURIComponent(code);
const stubs={
 "../../../../../lib/service-token":stub(`export async function serviceBearer(){globalThis.__opsProxy.exchanges++;return {ok:true,token:"t".repeat(120)};}`),
 "next/server":stub(`export class NextRequest{}
export class NextResponse extends Response{static json(body,init){return Response.json(body,init);}}`),
 "../../../../../lib/bounded-body":stub(`export async function readBoundedBody(request){return {ok:true,text:await request.text()};}`),
 "../../../../../lib/operations-auth":stub(`export const OPS_COOKIE={token:"ops_token"};
export const opsConfig=()=>({apiOrigin:"https://ops.example.test"});
export const opsCheckOrigin=()=>true;
export const opsCheckCsrf=()=>true;`),
};
let source=readFileSync(resolve("apps/web/app/api/operations/proxy/[...segments]/route.ts"),"utf8");
for(const [from,to] of Object.entries(stubs)){
 assert.ok(source.includes('"'+from+'"'),"route still imports "+from);
 source=source.replaceAll('"'+from+'"','"'+to+'"');
}
// The Issue #71 gate is exercised for real, not stubbed: with no env the dark modules must stay closed.
const gate="../../../../../lib/issue71-module-gate.mjs";
assert.ok(source.includes('"'+gate+'"'),"route still imports "+gate);
source=source.replaceAll('"'+gate+'"','"'+pathToFileURL(resolve("apps/web/lib/issue71-module-gate.mjs")).href+'"');
// So is the second try while new rights arrive: an answer that is not that refusal is passed on at once.
const arriving="../../../../../lib/identity-and-access/arriving-rights.mjs";
assert.ok(source.includes('"'+arriving+'"'),"route still imports "+arriving);
source=source.replaceAll('"'+arriving+'"','"'+pathToFileURL(resolve("apps/web/lib/identity-and-access/arriving-rights.mjs")).href+'"');
// And the short list of reads that need no right.
const members="../../../../../lib/service-token-exchange.mjs";
assert.ok(source.includes('"'+members+'"'),"route still imports "+members);
source=source.replaceAll('"'+members+'"','"'+pathToFileURL(resolve("apps/web/lib/service-token-exchange.mjs")).href+'"');
const dir=mkdtempSync(join(tmpdir(),"ops-proxy-route-"));
writeFileSync(join(dir,"route.ts"),source);
const route=await import(pathToFileURL(join(dir,"route.ts")).href);
rmSync(dir,{recursive:true,force:true});

async function call(method,segments){
 const state=globalThis.__opsProxy={exchanges:0,upstream:[]};
 const original=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{state.upstream.push({url:String(url),method:init.method});return Response.json({ok:true},{status:200});};
 try{
  const href="https://web.example.test/api/operations/proxy/"+segments.join("/");
  const request=new Request(href,method==="GET"?{method}:{method,headers:{"content-type":"application/json"},body:"{}"});
  Object.assign(request,{cookies:{get:()=>({value:"session"})},nextUrl:new URL(href)});
  const response=await route[method](request,{params:Promise.resolve({segments})});
  return {status:response.status,body:await response.json(),...state};
 }finally{globalThis.fetch=original;delete globalThis.__opsProxy;}
}
const reaches=async(method,path)=>{
 const r=await call(method,path.split("/"));
 assert.equal(r.status,200,path);
 assert.deepEqual(r.upstream,[{url:"https://ops.example.test/api/v1/operations/"+path,method}]);
};
const refused=async(method,path,error)=>{
 const r=await call(method,path.split("/"));
 assert.equal(r.status,404,path);
 assert.equal(r.body.error,error,path);
 assert.equal(r.upstream.length,0,"no upstream call for "+path);
 assert.equal(r.exchanges,0,"no token exchange for "+path);
};
const decision=`M21/items/${uuidA}/evidence-requests/${uuidB}/decision`;
const activation="M21/procurement/code-sets/URGENCY/codes/STAT-1/versions/3/activate";

test("the evidence decision route (6 segments) reaches the upstream",()=>reaches("POST",decision));
test("the M21 code-set activation route (9 segments, as the governance panel builds it) reaches the upstream",()=>reaches("POST",activation));
test("those routes stay POST only",async()=>{
 await refused("GET",decision,"route_denied");
 await refused("GET",activation,"route_denied");
});
test("the personal M37 inbox reaches the upstream by GET with a complete cursor or an exact item filter",async()=>{
 await reaches("GET","connectors/M37/inbox");
 await refused("POST","connectors/M37/inbox","route_denied");
 // Mark read is POST only; the history of one message is GET only.
 await reaches("POST","connectors/M37/inbox/read");
 await refused("GET","connectors/M37/inbox/read","route_denied");
 await reaches("GET",`connectors/M37/${uuidA}/history`);
 await refused("POST",`connectors/M37/${uuidA}/history`,"route_denied");
 const query=async q=>{
  const state=globalThis.__opsProxy={exchanges:0,upstream:[]},original=globalThis.fetch;
  globalThis.fetch=async url=>{state.upstream.push(String(url));return Response.json([],{status:200});};
  try{
   const request=new Request("https://web.example.test/api/operations/proxy/connectors/M37/inbox?"+q);
   Object.assign(request,{cookies:{get:()=>({value:"session"})},nextUrl:new URL(request.url)});
   return {status:(await route.GET(request,{params:Promise.resolve({segments:["connectors","M37","inbox"]})})).status,upstream:state.upstream};
  }finally{globalThis.fetch=original;delete globalThis.__opsProxy;}
 };
 const good=await query("limit=25&beforeAt=2026-12-03T05:00:00.123Z&beforeId="+uuidA);
 assert.equal(good.status,200);assert.ok(good.upstream[0].includes("beforeId="+uuidA)&&good.upstream[0].includes("limit=25"));
 const item=await query("limit=1&itemId="+uuidB);
 assert.equal(item.status,200);assert.equal(new URL(item.upstream[0]).searchParams.get("itemId"),uuidB);
 for(const bad of ["itemId=invalid","beforeAt=2026-12-03T05:00:00.123Z","beforeAt=now&beforeId="+uuidA,"recipientRef="+uuidB,"limit=500"]){const r=await query(bad);assert.equal(r.status,400,bad);assert.equal(r.upstream.length,0,bad);}
});
test("the page of a supplier, an item and a batch may ask for the 200 rows its services give, and no more",async()=>{
 const get=async(path,q)=>{
  const state=globalThis.__opsProxy={exchanges:0,upstream:[]},original=globalThis.fetch;
  globalThis.fetch=async url=>{state.upstream.push(String(url));return Response.json([],{status:200});};
  try{const request=new Request("https://web.example.test/api/operations/proxy/"+path+"?"+q);Object.assign(request,{cookies:{get:()=>({value:"session"})},nextUrl:new URL(request.url)});
   return {status:(await route.GET(request,{params:Promise.resolve({segments:path.split("/")})})).status,upstream:state.upstream};
  }finally{globalThis.fetch=original;delete globalThis.__opsProxy;}
 };
 for(const [path,more] of [["M21/procurement/forms","&subjectId="+uuidA],...["supplier-documents","supplier-payments"].map(p=>["M21/procurement/office/"+p,"&supplierRef="+uuidA]),...["contracts","supplier-performance","supplier-returns-credit"].map(p=>["M21/procurement/office/"+p,""]),
  ["M22/stores/lots/LOT-1/trace",""],["M22/stores/office/batches","&view=ALL&q=LOT-1"],["M22/stores/office/complaints",""],["M22/stores/office/supplier-scores",""]]){
  const good=await get(path,"limit=200"+more);assert.equal(good.status,200,path);const sent=new URL(good.upstream[0]).searchParams;
  for(const [k,v] of new URLSearchParams("limit=200"+more))assert.equal(sent.get(k),v,path+" "+k);
  const bad=await get(path,"limit=201"+more);assert.equal(bad.status,400,path);assert.equal(bad.upstream.length,0,path);
 }
});
test("unlisted paths of 6 to 9 segments are refused without any upstream call",async()=>{
 for(const path of [
  `M27/items/${uuidA}/evidence-requests/${uuidB}/decision`, // 6: module outside the evidence list
  `M21/items/${uuidA}/evidence-requests/${uuidB}/approve`, // 6: wrong verb
  `M21/items/not-a-uuid/evidence-requests/${uuidB}/decision`, // 6: malformed id
  `M21/items/${uuidA}/evidence-requests/${uuidB}/decision/extra`, // 7
  "M21/procurement/code-sets/URGENCY/codes/STAT-1/activate/now", // 8
  "M21/procurement/code-sets/URGENCY/codes/STAT-1/versions/3", // 8
  "provider-callbacks/M37/acme/cell/facility/x/y/z", // 8: provider callback is never proxied
  "M21/procurement/code-sets/SECRET/codes/STAT-1/versions/3/activate", // 9: set outside the governed list
  "M21/procurement/code-sets/URGENCY/codes/STAT-1/versions/0/activate", // 9: invalid version
 ])await refused("POST",path,"route_denied");
});
test("M31 document archive, content and print release reach the upstream; nothing else under documents does",async()=>{
 const doc="M31/documents/"+uuidA;
 await reaches("GET","M31/documents");
 for(const [m,p] of [["GET",doc],["GET",doc+"/content"],["POST",doc+"/content"],["POST",doc+"/print-releases"],["POST",doc+"/signing-reviews"],["POST",doc+"/signatures"],["POST",doc+"/amendments"]])await reaches(m,p);
 for(const [m,p] of [["GET",doc+"/print-releases"],["GET",doc+"/signing-reviews"],["POST",doc+"/signatures/x"],["POST",doc],["POST","M31/documents"],["POST","M22/documents/"+uuidA+"/print-releases"]])await refused(m,p,"route_denied");
});
test("anything longer than the longest allow-listed route is refused as an invalid path",()=>
 refused("POST",activation+"/extra","invalid_path"));

test("every https-only staff BFF proxy has a TLS edge route, certificate name and https origin in the e2e overlay",()=>{
 const overlay=readFileSync("deploy/synthetic/compose.e2e.yaml","utf8");
 // The TLS edge takes its host routes from e2e/edge-routes.mjs (tls-edge.mjs imports it).
 const edge=readFileSync("deploy/synthetic/e2e/tls-edge.mjs","utf8")+readFileSync("deploy/synthetic/e2e/edge-routes.mjs","utf8");
 const secrets=readFileSync("deploy/synthetic/init/secrets.sh","utf8");
 for(const [name,env] of [["analytics","ANALYTICS"],["audit","AUDIT"],["content","CONTENT"],["fleet","FLEET"],["integrations","INTEGRATION_MANAGEMENT"],["offline","OFFLINE"],["reliability","RELIABILITY"]]){
  const host=name+"-api-synthetic.test";
  assert.ok(overlay.includes(`MEDICURIA_${env}_API_ORIGIN: https://${host}:8443`),env);
  assert.match(overlay,new RegExp("aliases: \\[[^\\]]*"+host.replaceAll(".","\\.")),host);
  assert.ok(edge.includes(`"${host}":`),host);
  assert.ok(secrets.includes("dns:"+host),host);
 }
});

// The director's follow-up: a person's own actions, the groups an announcement reaches, one account entry, the supplier debt.
for(const path of ["governance/actions/mine","governance/announcement-audiences","governance/account-entries/"+uuidA,"M21/procurement/office/supplier-debts","M21/procurement/office/suppliers/"+uuidA+"/supplied"])
 test("reaches the upstream: "+path,()=>reaches("GET",path));
test("an account statement without its two days is refused before the upstream",async()=>{
 const r=await call("GET",["governance","account-statement"]);
 assert.equal(r.status,400);assert.equal(r.upstream.length,0);
});
