// SYNTHETIC-DEMO diagnostic: reads the M03 facility queue views as the triage nurse, straight from clinical-core.
import {readFileSync} from "node:fs";import {createSign,randomUUID,createPrivateKey} from "node:crypto";import {request as hreq} from "node:http";import {request as sreq} from "node:https";const request=(o,cb)=>process.env.EDGE?sreq({...o,host:"clinical-api-synthetic.test",port:8443,rejectUnauthorized:false},cb):hreq(o,cb);
const ENV=Object.fromEntries(readFileSync("/s/probe/ids.env","utf8").split("\n").filter(l=>l.includes("=")).map(l=>[l.slice(0,l.indexOf("=")),l.slice(l.indexOf("=")+1).trim()]));
const KEY=createPrivateKey({key:readFileSync("/s/probe/signing.pk8"),format:"der",type:"pkcs8"});
const b64=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
function token(actor){const now=Math.floor(Date.now()/1000);const h=b64({alg:"RS256",typ:"at+jwt",kid:ENV.KID});
 const p=b64({iss:(process.env.ISSUER??process.env.MEDICURIA_SYNTHETIC_ISSUER||"https://oidc-synthetic.test"),aud:"medicuria-synthetic-clinical",sub:actor,tenant_id:ENV.TENANT,facility_id:ENV.FACILITY,jti:randomUUID().replaceAll("-",""),iat:now,nbf:now,exp:now+300,auth_time:now,mfa:true,synthetic:true});
 const s=createSign("RSA-SHA256");s.update(h+"."+p);return h+"."+p+"."+s.sign(KEY).toString("base64url");}
await Promise.all((process.env.VIEWS??"FACILITY_QUEUE").split(",").map(async view=>{
 const r=await new Promise(res=>{const q=request({host:"clinical-core",port:8480,path:"/api/v1/triage/facility-queue?view="+view+(process.env.EXTRA??""),headers:{Authorization:"Bearer "+token(process.env.ACTOR),Accept:"application/json"}},x=>{let t="";x.on("data",c=>t+=c);x.on("end",()=>res(x.statusCode+" "+(process.env.FULL?t:t.slice(0,300))));});q.on("error",e=>res("ERR "+e));q.end();});
 console.log(view,r);}));
