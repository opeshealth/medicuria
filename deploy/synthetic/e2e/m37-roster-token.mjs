// SYNTHETIC test stack only. Keeps operations-core's M02 roster token fresh: operations-core reads {facilityId}.jwt from its roster token directory
// (medicuria.ops.notify.roster-token-dir) for every role lookup. A production deployment fills that directory from its secret store instead.
// The token holds only m02:read, for one facility, and expires after 15 minutes (its grant after 10), so it is renewed every 4 minutes.
// A failed renewal leaves the old file to expire: operations-core then holds role messages and records their escalation (fail closed).
import {readFileSync,writeFileSync,renameSync} from "node:fs";
import {workerHealth} from "./worker-health.mjs";
const cfg=JSON.parse(readFileSync(process.env.MEDICURIA_M37_ROSTER_CLIENT??"/run/medicuria/client.json","utf8"));
const dir=process.env.MEDICURIA_M37_ROSTER_TOKEN_DIR??"/out";
if(!/^[0-9a-f-]{36}$/.test(cfg.facility))throw new Error("invalid facility id");
async function renew(){
 const body=new URLSearchParams({grant_type:"client_credentials",client_id:cfg.client,client_secret:cfg.secret,audience:cfg.audience,medicuria_facility:cfg.facility});
 const r=await fetch(cfg.issuer+"/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
 if(!r.ok)throw new Error("issuer answered "+r.status);
 const t=(await r.json()).access_token;
 if(typeof t!=="string"||t.length>16384||t.split(".").length!==3)throw new Error("invalid token");
 const file=dir+"/"+cfg.facility+".jwt";
 writeFileSync(file+".tmp",t,{mode:0o644});renameSync(file+".tmp",file);
}
const health=workerHealth();
for(;;){
 let wait=240_000;
 try{await renew();health.renewed();console.log("SYNTHETIC M02 roster token renewed");}catch(e){console.error("SYNTHETIC M02 roster token not renewed: "+e.message);wait=15_000;}
 await new Promise(r=>setTimeout(r,wait));
}
