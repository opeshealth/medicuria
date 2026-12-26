// SYNTHETIC test stack only. Keeps clinical-core's two directory-read service tokens fresh: M12 reads M02 appointments and M10 reads the M24 published roster
// from <dir>/<facilityId>.jwt on every call. A production deployment fills those directories from its secret store instead.
// Each token carries only the permissions of its issuer client (secrets.sh / init/clinical-peers.sh), for one facility, expires after 15 minutes
// (its grant after 10) and is renewed every 4 minutes. A failed renewal leaves the old file to expire, so the reader then refuses (fail closed).
import {readFileSync,writeFileSync,renameSync,mkdirSync} from "node:fs";
import {workerHealth} from "./worker-health.mjs";
const cfg=JSON.parse(readFileSync(process.env.MEDICURIA_PEER_TOKENS_CLIENT??"/run/medicuria/clients.json","utf8"));
const out=process.env.MEDICURIA_PEER_TOKENS_DIR??"/out";
if(!/^[0-9a-f-]{36}$/.test(cfg.facility))throw new Error("invalid facility id");
async function renew(t){
 if(!/^[a-z0-9-]{1,40}$/.test(t.dir))throw new Error("invalid directory name");
 // programmes-core reads one token per owner module, <facility>.M19.jwt, from one directory (OwnerRecords).
 if(t.module!==undefined&&!/^M[0-9]{2}$/.test(t.module))throw new Error("invalid module");
 const body=new URLSearchParams({grant_type:"client_credentials",client_id:t.client,client_secret:t.secret,audience:t.audience,medicuria_facility:cfg.facility});
 const r=await fetch(cfg.issuer+"/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
 if(!r.ok)throw new Error("issuer answered "+r.status);
 const token=(await r.json()).access_token;
 if(typeof token!=="string"||token.length>8000||token.split(".").length!==3)throw new Error("invalid token");
 mkdirSync(out+"/"+t.dir,{recursive:true,mode:0o755});
 const file=out+"/"+t.dir+"/"+cfg.facility+(t.module?"."+t.module:"")+".jwt";
 writeFileSync(file+".tmp",token,{mode:0o644});renameSync(file+".tmp",file);
}
const health=workerHealth();
for(;;){
 let wait=240_000;
 for(const t of cfg.targets){
  try{await renew(t);console.log("SYNTHETIC peer token renewed: "+t.dir);}
  catch(e){console.error("SYNTHETIC peer token not renewed ("+t.dir+"): "+e.message);wait=15_000;}
 }
 if(wait===240_000)health.renewed(); // every token, not only one of them
 await new Promise(r=>setTimeout(r,wait));
}
