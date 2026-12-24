// Runs the real route of the director's "Emergency access" card. The session token of the web client names no facility and no permission,
// so the route must take both from the operations token the session is exchanged for. Reading them from the session answered 401 to everyone.
import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";

const viewer="11111111-1111-4111-8111-111111111111",facility="22222222-2222-4222-8222-222222222222";
const stub=code=>"data:text/javascript,"+encodeURIComponent(code);
const base="../../../../lib/";
const stubs={
 "next/server":stub("export class NextRequest{}\nexport class NextResponse extends Response{static json(b,i){return Response.json(b,i);}}"),
 [base+"operations-auth"]:stub("export const OPS_COOKIE={token:'t'};export const opsConfig=()=>({issuer:'https://issuer.example.test',clientId:'web'});"),
 [base+"service-token"]:stub("export const serviceBearer=async(t,s)=>globalThis.__overview.exchange(t,s);"),
 [base+"verified-oidc-session.mjs"]:stub("export const fetchIssuerJwks=async()=>globalThis.__overview.jwks;"),
 [base+"app-shell/verified-claims.mjs"]:pathToFileURL(resolve("apps/web/lib/app-shell/verified-claims.mjs")).href,
};
let source=readFileSync(resolve("apps/web/app/api/identity-and-access/emergency-access-overview/route.ts"),"utf8");
for(const [from,to] of Object.entries(stubs)){assert.ok(source.includes('"'+from+'"'),"route still imports "+from);source=source.replaceAll('"'+from+'"','"'+to+'"');}
const dir=mkdtempSync(join(tmpdir(),"emergency-overview-"));
writeFileSync(join(dir,"route.ts"),source);
const route=await import(pathToFileURL(join(dir,"route.ts")).href);
rmSync(dir,{recursive:true,force:true});

const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const part=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
const now=Math.floor(Date.now()/1000);
const token=claims=>{const input=part({alg:"RS256",kid:"k"})+"."+part({iss:"https://issuer.example.test",sub:viewer,iat:now,exp:now+600,...claims});return input+"."+sign("RSA-SHA256",Buffer.from(input),privateKey).toString("base64url");};
const session=token({aud:"web"});
async function read(operations){
 Object.assign(process.env,{MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://signin.example.test",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:"x".repeat(40),MEDICURIA_OPS_OIDC_AUDIENCE:"operations"});
 const asked=[],real=globalThis.fetch;
 globalThis.__overview={jwks:{keys:[{...publicKey.export({format:"jwk"}),kid:"k",use:"sig"}]},exchange:(t,s)=>t===session&&s==="operations"?operations:{ok:false,status:401,error:"identity_denied"}};
 globalThis.fetch=async url=>{asked.push(new URL(url));return Response.json({items:[],pendingReview:0,overdue:0,active:0});};
 try{const r=await route.GET({cookies:{get:()=>({value:session})}});return {status:r.status,body:await r.json(),asked};}
 finally{globalThis.fetch=real;delete globalThis.__overview;}
}
const allowed=["identity:emergency_access_overview"];
test("the director reads the overview of the facility named in the operations token",async()=>{
 const r=await read({ok:true,token:token({aud:["operations"],medicuria_facility:facility,medicuria_permissions:allowed})});
 assert.equal(r.status,200);assert.equal(r.asked[0].searchParams.get("facility_id"),facility);assert.equal(r.asked[0].searchParams.get("viewer_ref"),viewer);
});
test("without the permission, without a facility, for another audience or without an exchange nothing is asked",async()=>{
 const cases=[[403,{ok:true,token:token({aud:["operations"],medicuria_facility:facility,medicuria_permissions:["m29:read"]})}],
  [401,{ok:true,token:token({aud:["operations"],medicuria_permissions:allowed})}],[401,{ok:true,token:token({aud:["hr"],medicuria_facility:facility,medicuria_permissions:allowed})}],
  [403,{ok:false,status:403,error:"service_access_denied"}]];
 for(const [status,operations] of cases){const r=await read(operations);assert.equal(r.status,status);assert.equal(r.asked.length,0);}
});
