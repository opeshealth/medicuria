// Every signed-in staff member reads the hospital's display profile, and nothing more. Three parts are exercised for real:
// the provisioning script on a throw-away personas file, the operations proxy route with stubbed identity and upstream, and the source
// guarantees that keep a token without a module permission out of every other operations route. Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";

const OPS="medicuria-synthetic-operations",DISPLAY="M29/facility-profile/display";
const JAVA=resolve("services/operations-core/src/main/java/org/medicuria/operations");
const java=name=>readFileSync(join(JAVA,name),"utf8");
const slash=p=>p.replaceAll("\\","/");

// ---------- provisioning: deploy/synthetic/init/staff-display-access.sh ----------
const T="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",F="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",C="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const persona=(n,key,ents)=>[key,"SYNTHETIC "+key,id(n),T,F,C,ents].join("|");
const BEFORE=[
 persona(1,"registrar","medicuria-synthetic-clinical="),
 persona(2,"wardnurse","medicuria-synthetic-clinical="),
 persona(3,"pharmacist","medicuria-synthetic-pharmacy=pharmacy.read,pharmacy.dispense;medicuria-synthetic-clinical="),
 persona(4,"hrmanager","medicuria-synthetic-hr=m24:staff_read,m24:leave_read"),
 persona(5,"coveragemaker","medicuria-synthetic-programmes=ohn:coverage_propose"),
 persona(6,"procurement",OPS+"=m21:read,m21:create,m21:submit"),
 persona(7,"clinician","medicuria-synthetic-clinical=;"+OPS+"=m37:inbox"),
 persona(8,"patient","medicuria-synthetic-portal=patient.self"),
 persona(9,"portalpatient","medicuria-synthetic-portal="),
];
/** The issuer's own reading of the file (deploy/synthetic/oidc-issuer/Issuer.java loadPersonas), so a line it would refuse fails here too. */
function issuerReads(text){
 const out=new Map();
 for(const line of text.split("\n")){
  if(!line.trim()||line.startsWith("#"))continue;
  const f=line.split("|");
  assert.equal(f.length,7,"bad persona line");
  const ent=new Map();
  for(const pair of f[6].split(";")){
   const eq=pair.indexOf("=");
   assert.ok(eq>=1,"bad entitlement");
   ent.set(pair.slice(0,eq),pair.length===eq+1?[]:pair.slice(eq+1).split(","));
  }
  out.set(f[0],{sub:f[2],tenant:f[3],facility:f[4],cell:f[5],entitlements:ent});
 }
 return out;
}
function provision(lines){
 const root=mkdtempSync(join(tmpdir(),"display-access-"));
 mkdirSync(join(root,"issuer"));mkdirSync(join(root,"seed"));
 const file=join(root,"issuer","personas.txt");
 if(lines)writeFileSync(file,lines.join("\n")+"\n");
 writeFileSync(join(root,"seed","ops_grants.txt"),id(6)+"|m21:read\n");
 const run=()=>spawnSync("sh",[slash(resolve("deploy/synthetic/init/staff-display-access.sh")),slash(root)],{encoding:"utf8"});
 return {root,file,run,read:()=>readFileSync(file,"utf8"),done:()=>rmSync(root,{recursive:true,force:true})};
}
const shell=spawnSync("sh",["-c","command -v awk && command -v cut && command -v grep"],{encoding:"utf8"}).status===0;

test("every staff account gets the operations audience with no permission; nothing else changes",{skip:!shell&&"no POSIX shell here"},()=>{
 const p=provision(BEFORE);
 try{
  const first=p.run();
  assert.equal(first.status,0,first.stderr);
  assert.match(first.stdout,/5 account\(s\) given the display entitlement/);
  const after=p.read().trimEnd().split("\n"),was=issuerReads(BEFORE.join("\n")),now=issuerReads(after.join("\n"));
  assert.equal(after.length,BEFORE.length);
  for(const [key,before] of was){
   const a=now.get(key);
   assert.deepEqual([a.sub,a.tenant,a.facility,a.cell],[before.sub,before.tenant,before.facility,before.cell],key+": account id and scope unchanged");
   for(const [aud,perms] of before.entitlements)assert.deepEqual(a.entitlements.get(aud),perms,key+" keeps "+aud+" exactly");
  }
  for(const key of ["registrar","wardnurse","pharmacist","hrmanager","coveragemaker"]){
   assert.deepEqual(now.get(key).entitlements.get(OPS),[],key+" holds the operations audience with no permission");
   assert.equal(now.get(key).entitlements.size,was.get(key).entitlements.size+1,key+" gained that audience only");
  }
  // an account that already acts on operations keeps its line byte for byte: no permission is added or removed
  assert.equal(after[5],BEFORE[5]);assert.equal(after[6],BEFORE[6]);
  // patients are not staff
  assert.equal(after[7],BEFORE[7]);assert.equal(after[8],BEFORE[8]);
  assert.ok(!now.get("patient").entitlements.has(OPS)&&!now.get("portalpatient").entitlements.has(OPS));
  // no workforce grant is written: the display route needs none, and every other route still needs one
  assert.equal(readFileSync(join(p.root,"seed","ops_grants.txt"),"utf8"),id(6)+"|m21:read\n");
  assert.deepEqual(readdirSync(join(p.root,"issuer")),["personas.txt"],"no temporary file is left for the issuer to see");
  // safe to run again on the same files
  const once=p.read(),second=p.run();
  assert.equal(second.status,0,second.stderr);
  assert.match(second.stdout,/0 account\(s\) given/);
  assert.equal(p.read(),once);
 }finally{p.done();}
});
test("a damaged or missing personas file is refused and left as it is",{skip:!shell&&"no POSIX shell here"},()=>{
 const bad=provision([BEFORE[0],"wardnurse|SYNTHETIC nurse|"+id(2)+"|"+T+"|"+F+"|medicuria-synthetic-clinical="]);
 try{
  const before=bad.read(),r=bad.run();
  assert.notEqual(r.status,0);assert.match(r.stderr,/nothing was changed/);
  assert.equal(bad.read(),before);
  assert.deepEqual(readdirSync(join(bad.root,"issuer")),["personas.txt"]);
 }finally{bad.done();}
 const none=provision(null);
 try{assert.notEqual(none.run().status,0);}finally{none.done();}
});
test("the stack applies it on every fresh start, and the issuer still refuses an audience an account does not hold",()=>{
 const secrets=readFileSync("deploy/synthetic/init/secrets.sh","utf8");
 const at=secrets.indexOf('sh /init/staff-display-access.sh "$OUT"');
 assert.ok(at>0,"secrets.sh runs the script");
 assert.ok(at>secrets.indexOf("PERS\n# Personas from init/personas.catalog")&&at>secrets.indexOf("chartclinician|"),"after every persona is written");
 assert.ok(at<secrets.indexOf("sh /init/pilot-roles.sh"),"before the pilot roles, which merge into the line");
 const issuer=readFileSync("deploy/synthetic/oidc-issuer/Issuer.java","utf8");
 assert.ok(issuer.includes('if (aud == null || !p.entitlements.containsKey(aud)) { json(x, 400, "{\\"error\\":\\"invalid_target\\"}"); return; }'));
 assert.ok(issuer.includes("pair.length() == eq + 1 ? List.of()"),"an audience with no permission is a valid entitlement");
 const script=readFileSync("deploy/synthetic/init/staff-display-access.sh","utf8");
 for(const never of ["ops_grants","ops_roster","workforce_grants","psql","roster.txt","uuid"])assert.ok(!script.includes(never),"the script never touches "+never);
});

// ---------- service: a token without a module permission opens the display route and no other ----------
test("operations-core admits a permission-less member on the display route only",()=>{
 const grants=java("ModuleGrants.java");
 assert.ok(grants.includes('if(grants==null||grants.isEmpty()||grants.size()>512)throw new WorkflowViolation("grant_denied");'),"an empty permission list is refused");
 assert.ok(grants.includes('if(owned.isEmpty())throw new WorkflowViolation("grant_denied");'));
 assert.ok(java("OperationsActor.java").includes('ModuleGrants.owned(jwt.getClaimAsStringList("medicuria_permissions"),OWNED)'));
 assert.ok(java("billing/BillingAdmission.java").includes('ModuleGrants.owned(jwt.getClaimAsStringList("medicuria_permissions"),GRANT)'));
 assert.ok(java("WorkforceAdmission.java").includes("OperationsActor.fromVerifiedJwt(verifiedJwt)"));
 // FacilityMembership is the only way in without a permission, and one controller uses it, for one GET
 const users=[];
 const walk=dir=>{for(const e of readdirSync(dir,{withFileTypes:true})){
  const p=join(dir,e.name);
  if(e.isDirectory())walk(p);
  else if(e.name.endsWith(".java")&&e.name!=="FacilityMembership.java"&&readFileSync(p,"utf8").includes("FacilityMembership"))users.push(e.name);
 }};
 walk(JAVA);
 // 2026-12-09: the hospital areas list (names and references only) is also readable by any facility member, on one GET;
 // its settings read and its change still require an authoritative grant.
 // 2026-12-11: the M29 emergency status (is a mass-casualty status declared?) is readable by any facility member, on one GET;
 // its history and its change still require an authoritative grant.
 assert.deepEqual(users.sort(),["EmergencyStatusApi.java","FacilityDisplayApi.java","HospitalAreas.java","HospitalAreasApi.java"]);
 const emergencyApi=java("EmergencyStatusApi.java");
 assert.equal((emergencyApi.match(/FacilityMembership\.fromVerifiedJwt/g)||[]).length,1);
 assert.match(emergencyApi,/@GetMapping\s*public ResponseEntity<Map<String,Object>> current\(@AuthenticationPrincipal Jwt jwt\)\{[\s\S]*?status\.current\(FacilityMembership\.fromVerifiedJwt\(jwt\)/);
 assert.equal((emergencyApi.match(/status\.(?:history|change)\(admission\.requireAuthoritativeGrant\(jwt\)/g)||[]).length,2,"history and change need a grant");
 assert.ok(!/@RequestParam|@PathVariable|@RequestHeader/.test(emergencyApi),"nothing in the request can name a facility");
 const areasApi=java("HospitalAreasApi.java");
 assert.equal((areasApi.match(/FacilityMembership\.fromVerifiedJwt/g)||[]).length,1);
 assert.match(areasApi,/@GetMapping\s*public ResponseEntity<Map<String,Object>> display\(@AuthenticationPrincipal Jwt jwt\)\{\s*return [^;]*areas\.display\(FacilityMembership\.fromVerifiedJwt\(jwt\)\)/);
 assert.equal((areasApi.match(/admission\.requireAuthoritativeGrant\(jwt\)/g)||[]).length,2,"settings and change need a grant");
 assert.ok(!/@RequestParam|@PathVariable|@RequestHeader/.test(areasApi),"nothing in the request can name a facility");
 const display=java("FacilityDisplayApi.java");
 assert.deepEqual(display.match(/@(Get|Post|Put|Delete|Patch|Request)Mapping\("[^"]*"\)/g),['@RequestMapping("/api/v1/operations/M29")','@GetMapping("/facility-profile/display")']);
 assert.ok(!/@RequestParam|@PathVariable|@RequestHeader|@RequestBody|getParameter|getHeader/.test(display),"nothing in the request can name a facility");
 assert.ok(!/service\.(history|change)/.test(display));
 assert.match(display,/public record Display\(boolean configured,FacilityProfileService\.Values values,String timeZone,int pausedFormHours,String phoneCountryCode\)/);
 const membership=java("FacilityMembership.java");
 assert.ok(membership.includes("new OperationWorkflow.Actor(actor,cell,facility,Set.of())"),"the member carries no permission");
 assert.ok(membership.includes('jwt.getClaimAsString("medicuria_cell")')&&membership.includes('jwt.getClaimAsString("medicuria_facility")'));
 // the full profile, its history and its change keep the workforce grant and their permissions
 const api=java("FacilityProfileApi.java"),service=java("FacilityProfileService.java");
 const routes=api.match(/@(Get|Post|Put|Delete|Patch)Mapping\(/g).length;
 assert.ok(routes>=3);assert.equal(api.split("admission.requireAuthoritativeGrant(jwt)").length-1,routes,"every route, the proposed changes too");
 assert.ok(!api.includes("FacilityMembership"));
 assert.ok(service.includes('actor.require("m29:read")')&&service.includes('actor.require("m29:settings_manage")'));
 // signed out: the filter chain still needs a verified token on every route but the two HMAC callbacks
 // and (2026-12-19) two public GETs: the printed-paper check and the hospital identity of public blank forms
 const security=java("OperationsSecurity.java");
 assert.deepEqual(security.match(/\.requestMatchers\([^)]*\)\.permitAll\(\)/g),[
  '.requestMatchers("/api/v1/operations/provider-callbacks/M37/*/*/*").permitAll()',
  '.requestMatchers("/api/v1/operations/provider-callbacks/M25/*/*/*").permitAll()',
  '.requestMatchers(org.springframework.http.HttpMethod.GET,"/api/v1/operations/public/print-verification/*/*/*").permitAll()',
  '.requestMatchers(org.springframework.http.HttpMethod.GET,"/api/v1/operations/public/hospital-identity").permitAll()'
 ]);
 assert.equal(security.split(".permitAll()").length-1,4);
 assert.ok(!/facility-profile/.test(security)&&security.includes(".anyRequest().authenticated()"));
});

// ---------- web: the real operations proxy route with stubbed identity and upstream ----------
const stub=code=>"data:text/javascript,"+encodeURIComponent(code);
const stubs={
 "../../../../../lib/service-token":stub(`export async function serviceBearer(token,service){const s=globalThis.__display;s.exchanges.push([token,service]);return s.bearer;}`),
 "next/server":stub(`export class NextRequest{}
export class NextResponse extends Response{static json(body,init){return Response.json(body,init);}}`),
 "../../../../../lib/bounded-body":stub(`export async function readBoundedBody(request){return {ok:true,text:await request.text()};}`),
 "../../../../../lib/operations-auth":stub(`export const OPS_COOKIE={token:"ops_token"};
export const opsConfig=()=>({apiOrigin:"https://ops.example.test"});
export const opsCheckOrigin=()=>true;
export const opsCheckCsrf=()=>true;`),
 "../../../../../lib/issue71-module-gate.mjs":pathToFileURL(resolve("apps/web/lib/issue71-module-gate.mjs")).href,
 "../../../../../lib/service-token-exchange.mjs":pathToFileURL(resolve("apps/web/lib/service-token-exchange.mjs")).href,
 "../../../../../lib/identity-and-access/arriving-rights.mjs":pathToFileURL(resolve("apps/web/lib/identity-and-access/arriving-rights.mjs")).href,
};
let source=readFileSync(resolve("apps/web/app/api/operations/proxy/[...segments]/route.ts"),"utf8");
for(const [from,to] of Object.entries(stubs)){
 assert.ok(source.includes('"'+from+'"'),"route still imports "+from);
 source=source.replaceAll('"'+from+'"','"'+to+'"');
}
const dir=mkdtempSync(join(tmpdir(),"display-proxy-"));
writeFileSync(join(dir,"route.ts"),source);
const route=await import(pathToFileURL(join(dir,"route.ts")).href);
rmSync(dir,{recursive:true,force:true});
const MEMBER={ok:true,token:"m".repeat(120)};
const ANSWER={configured:true,values:{hospitalName:"Synthetic Hospital",city:"Synthetic-City"},timeZone:"Africa/Douala"};
async function call(method,path,{query="",bearer=MEMBER,session="session"}={}){
 const state=globalThis.__display={exchanges:[],upstream:[],bearer};
 const original=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{state.upstream.push({url:String(url),method:init.method,authorization:init.headers.Authorization,body:init.body});return Response.json(ANSWER,{status:200});};
 try{
  const href="https://web.example.test/api/operations/proxy/"+path+query;
  const request=new Request(href,method==="GET"?{method}:{method,headers:{"content-type":"application/json"},body:"{}"});
  Object.assign(request,{cookies:{get:()=>session?{value:session}:undefined},nextUrl:new URL(href)});
  const response=await route[method](request,{params:Promise.resolve({segments:path.split("/")})});
  return {status:response.status,body:await response.json(),cache:response.headers.get("cache-control"),...state};
 }finally{globalThis.fetch=original;delete globalThis.__display;}
}
test("a signed-in member reads the display profile through the proxy with the operations token of the session",async()=>{
 const r=await call("GET",DISPLAY);
 assert.equal(r.status,200);assert.deepEqual(r.body,ANSWER);assert.equal(r.cache,"no-store");
 assert.deepEqual(r.exchanges,[["session","operations"]],"the session is exchanged for the operations audience, nothing else");
 assert.deepEqual(r.upstream,[{url:"https://ops.example.test/api/v1/operations/"+DISPLAY,method:"GET",authorization:"Bearer "+MEMBER.token,body:undefined}]);
});
test("the caller cannot name a facility, and the display route is read only",async()=>{
 for(const query of ["?facility="+F,"?cell="+C,"?facilityId="+F+"&cell="+C,"?tenant="+T]){
  const r=await call("GET",DISPLAY,{query});
  assert.equal(r.status,400,query);assert.equal(r.body.error,"unsupported_filter");assert.equal(r.upstream.length,0,"nothing is sent for "+query);
 }
 const limited=await call("GET",DISPLAY,{query:"?limit=5"});
 assert.equal(limited.status,400);assert.equal(limited.body.error,"invalid_limit");assert.equal(limited.upstream.length,0);
 for(const method of ["PUT","POST"]){
  const r=await call(method,DISPLAY);
  assert.equal(r.status,404,method);assert.equal(r.body.error,"route_denied");
  assert.equal(r.exchanges.length,0);assert.equal(r.upstream.length,0);
 }
 for(const path of [DISPLAY+"/x","M29/facility-profile/Display","M29/facility-profile/display2","M21/facility-profile/display","M29/facility-profile/history/display"]){
  const r=await call("GET",path);
  assert.equal(r.status,404,path);assert.equal(r.upstream.length,0,path);
 }
});
test("a signed-out caller and an account without the operations audience are refused before the service",async()=>{
 const out=await call("GET",DISPLAY,{bearer:{ok:false,status:401,error:"identity_denied"},session:""});
 assert.equal(out.status,401);assert.equal(out.body.error,"identity_denied");assert.equal(out.upstream.length,0);
 assert.deepEqual(out.exchanges,[[undefined,"operations"]]);
 // a patient portal account holds no operations audience: the issuer refuses the exchange
 const patient=await call("GET",DISPLAY,{bearer:{ok:false,status:403,error:"service_access_denied"}});
 assert.equal(patient.status,403);assert.equal(patient.body.error,"service_access_denied");assert.equal(patient.upstream.length,0);
 const down=await call("GET",DISPLAY,{bearer:{ok:false,status:503,error:"service_token_unavailable"}});
 assert.equal(down.status,503);assert.equal(down.upstream.length,0);
});
test("the session token itself is never sent to the service",()=>{
 const token=readFileSync("apps/web/lib/service-token.ts","utf8");
 assert.ok(token.includes('if(!sessionToken)return {ok:false,status:401,error:"identity_denied"};'));
 const exchange=readFileSync("apps/web/lib/service-token-exchange.mjs","utf8");
 assert.ok(exchange.includes('if(body?.error==="invalid_target")return denied(403,"service_access_denied");'),"an account without the audience stays refused");
});

// ---------- web: screens and prints read the display route, the settings screen keeps the full one ----------
test("screens read the display route; only the settings screen reads version and history",async()=>{
 const lib=await import(pathToFileURL(resolve("apps/web/lib/facility-configuration/facility-settings.ts")).href);
 assert.equal(lib.DISPLAY_PROFILE_PATH,"/api/operations/proxy/"+DISPLAY);
 const shared=readFileSync("apps/web/lib/facility-profile.ts","utf8");
 assert.ok(shared.includes("readFacilityProfile()")&&!shared.includes("/api/"),"the shared reader holds no address of its own");
 const reader=readFileSync("apps/web/lib/facility-configuration/facility-settings.ts","utf8");
 assert.equal(reader.split("/api/operations/proxy/M29/facility-profile").length-1,1,"one address, the display one");
 // a nurse or pharmacist answer: no name is invented when the profile is not saved yet
 const empty=await lib.readFacilityProfile(async()=>({ok:true,json:async()=>({configured:false,values:{hospitalName:null,defaultCurrency:null,defaultLanguage:"en",dateFormat:"DD/MM/YYYY",timeFormat:"24H"},timeZone:null})}));
 assert.equal(empty.configured,false);assert.equal(empty.values.hospitalName,null);assert.equal(empty.values.defaultCurrency,null);assert.equal(empty.timeZone,null);
 for(const status of [401,403,404,503])assert.equal(await lib.readFacilityProfile(async()=>({ok:false,status})),lib.NEUTRAL_PROFILE);
});
