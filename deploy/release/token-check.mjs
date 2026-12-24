// Proves after a swap that the clinical, operations and HR services accept a sign-in token of the issuer that runs now: a page that answers 200 does not.
// Run by deploy.sh in a throw-away web container, read from stdin, with the secrets volume read-only at /s. Three reads of settings and duty times; it reads
// no patient, changes nothing and prints no token. No member of staff is signed in: operations and HR are asked with two service logins of the stack, and
// the clinical service with the stack's own technical account "clinician", through the token exchange the pharmacy uses.
import {readFileSync} from "node:fs";
import {createPrivateKey,randomUUID,sign} from "node:crypto";
const S=process.env.TOKEN_CHECK_DIR??"/s",read=p=>readFileSync(`${S}/${p}`,"utf8"),line=(p,id)=>{
 const l=read(p).split("\n").find(r=>r.startsWith(id+"|"));if(!l)throw Error(`${id} is not in ${p}`);return l.trim().split("|");};
const issuer=(process.env.TOKEN_CHECK_ISSUER??read("issuer/issuer_url")).trim(),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function token(form){
 const r=await fetch(issuer+"/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(form),signal:AbortSignal.timeout(10_000)});
 if(!r.ok)throw Error(`the issuer gave no token (${r.status})`);
 return (await r.json()).access_token;
}
function service(id){const [,secret,audience,,facility]=line("issuer/service_clients",id);
 return token({grant_type:"client_credentials",client_id:id,client_secret:secret,audience,medicuria_facility:facility});}
function clinical(){
 const [,,sub]=line("issuer/personas.txt","clinician"),[id,secret,pharmacy]=line("issuer/exchange_clients","medicuria-synthetic-m13-release"),now=Math.floor(Date.now()/1000);
 const b=v=>Buffer.from(JSON.stringify(v)).toString("base64url"),head=b({alg:"RS256",typ:"JWT",kid:read("issuer/jwk_kid").trim()})+"."
  +b({iss:issuer,aud:[pharmacy],sub,jti:randomUUID().replaceAll("-",""),iat:now,nbf:now,exp:now+60,auth_time:now,synthetic:true});
 const key=createPrivateKey({key:readFileSync(`${S}/issuer/signing.pk8`),format:"der",type:"pkcs8"});
 return token({grant_type:"urn:ietf:params:oauth:grant-type:token-exchange",client_id:id,client_secret:secret,subject_token:head+"."+sign("sha256",Buffer.from(head),key).toString("base64url"),
  subject_token_type:"urn:ietf:params:oauth:token-type:access_token",audience:read("issuer/clinical_audience").trim()});
}
// 403 from the clinical service still means that it accepted the token and knows the account; a refused token is 401.
const CHECKS=[["clinical-core",clinical,process.env.TOKEN_CHECK_CLINICAL??"http://clinical-core:8480","/api/v1/clinical/workflow-rules",[200,403]],
 ["operations-core",()=>service("medicuria-synthetic-m20-ledger"),process.env.TOKEN_CHECK_OPERATIONS??"http://operations-core:8094","/api/v1/operations/M19/billing/tariff-prices",[200]],
 ["hr-payroll-core",()=>service("medicuria-synthetic-m10-roster"),process.env.TOKEN_CHECK_HR??"http://hr-payroll-core:8103","/api/v1/hr/shift-authority?horizonMinutes=1",[200]]];
// With TOKEN_CHECK_PAYMENT=1 also: the login with which laboratory and imaging ask whether something is paid. It asks about a service nobody ordered.
if(process.env.TOKEN_CHECK_PAYMENT==="1")CHECKS.push(["operations-core",()=>service("medicuria-synthetic-m03-clearance"),process.env.TOKEN_CHECK_OPERATIONS??"http://operations-core:8094",
 "/api/v1/operations/M19/billing/payment-states?kind=LAB_TEST&ref="+randomUUID(),[200],"the payment question"]);
let bad=0;
const only=process.env.TOKEN_CHECK_ONLY?.split(" ");
for(const [name,make,base,path,good,what=""] of CHECKS){
 if(only&&!only.includes(name))continue;
 let said="";
 for(let i=0;i<6;i++){  // a service that was just swapped may need a moment
  if(i)await wait(Number(process.env.TOKEN_CHECK_PAUSE_MS??5000));
  try{
   const r=await fetch(base+path,{headers:{Authorization:"Bearer "+await make(),Accept:"application/json"},signal:AbortSignal.timeout(10_000)});
   await r.arrayBuffer();said=String(r.status);if(good.includes(r.status)){said="";break;}
  }catch(e){said=e.message;}
 }
 console.log((said?`token REFUSED by ${name}: ${said}`:`token accepted by ${name}`)+(what&&` (${what})`));if(said)bad=1;
}
process.exitCode=bad;
