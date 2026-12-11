// SYNTHETIC demo only. Signs in demo roles and hammers the read endpoints that role homes auto-refresh, to find slow or failing paths.
// Usage: node dashboards-load.mjs [users=60] [seconds=60]   (needs MEDICURIA web at https://medicuria.hospital:13443; run on the host)
import {request} from "node:https";
import tls from "node:tls";
const WEB="medicuria.hospital",PORT=13443;
const users=Number(process.argv[2]||60),seconds=Number(process.argv[3]||60);
process.env.NODE_TLS_REJECT_UNAUTHORIZED="0";
const ROLES={
 "triage-nurse":["/api/clinical/triage/facility-queue?view=AWAITING_PRIORITY","/api/clinical/triage/facility-queue?view=AWAITING_ASSIGNMENT"],
 doctor:["/api/clinical/triage/facility-queue?view=AWAITING_ASSIGNMENT","/api/beds/proxy/census"],
 nurse:["/api/beds/proxy/census","/api/beds/proxy/encounter-worklist"],
 pharmacist:["/api/pharmacy/proxy/queue","/api/pharmacy/proxy/stock","/api/pharmacy/proxy/exceptions"],
 accountant:["/api/billing-and-cashier/proxy/invoices?status=ISSUED&limit=100","/api/billing-and-cashier/proxy/payments","/api/insurance/proxy/claims?limit=100"],
 "lab-technician":["/api/lab/proxy/orders"],
};
function http(method,path,{cookies="",body,headers={}}={}){
 return new Promise(res=>{
  const t0=performance.now();
  const r=request({host:WEB,port:PORT,path,method,rejectUnauthorized:false,headers:{Cookie:cookies,Accept:"application/json",Origin:`https://${WEB}:${PORT}`,...headers}},resp=>{
   const chunks=[];resp.on("data",c=>chunks.push(c));resp.on("end",()=>res({status:resp.statusCode,ms:performance.now()-t0,headers:resp.headers,body:Buffer.concat(chunks).toString()}));
  });
  r.setTimeout(60000,()=>{r.destroy();res({status:0,ms:performance.now()-t0,headers:{},body:""});});
  r.on("error",()=>res({status:0,ms:performance.now()-t0,headers:{},body:""}));
  if(body)r.write(body);r.end();
 });
}
const jar=(h,old="")=>{const m=new Map(old.split("; ").filter(Boolean).map(c=>[c.split("=")[0],c]));for(const c of h["set-cookie"]??[])m.set(c.split("=")[0],c.split(";")[0]);return [...m.values()].join("; ");};
async function login(role){
 let r=await http("POST","/api/operations/auth/demo-start",{body:"role="+role,headers:{"Content-Type":"application/x-www-form-urlencoded"}});
 let c=jar(r.headers);
 for(let i=0;i<6&&r.status>=300&&r.status<400;i++){
  const loc=new URL(r.headers.location,`https://${WEB}:${PORT}`);
  const host=loc.hostname==="oidc-synthetic.test"?WEB:loc.hostname;
  r=await new Promise(res=>{const t0=performance.now();const q=request({host,port:loc.hostname==="oidc-synthetic.test"?443:(loc.port||443),path:loc.pathname+loc.search,method:"GET",rejectUnauthorized:false,headers:{Cookie:c,Host:loc.host}},resp=>{resp.resume();resp.on("end",()=>res({status:resp.statusCode,headers:resp.headers,ms:performance.now()-t0}));});q.on("error",()=>res({status:0,headers:{}}));q.end();});
  c=jar(r.headers,c);
  if(r.headers.location&&r.headers.location.includes(`${WEB}:${PORT}`)){r=await http("GET",new URL(r.headers.location).pathname+new URL(r.headers.location).search,{cookies:c});c=jar(r.headers,c);}
 }
 return c;
}
const stats=new Map();
const rec=(k,r)=>{const s=stats.get(k)??{ms:[],ok:0,bad:0,codes:{}};s.ms.push(r.ms);(r.status===200?s.ok++:s.bad++);s.codes[r.status]=(s.codes[r.status]||0)+1;stats.set(k,s);};
const pct=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return s.length?Math.round(s[Math.min(s.length-1,Math.floor(s.length*p))]):0;};
const roles=Object.keys(ROLES);
console.log(`signing in ${roles.length} demo roles`);
const sessions={};
for(const r of roles){sessions[r]=await login(r);console.log(r,sessions[r]?"cookie "+(sessions[r].split("; ").length):"none");}
const end=Date.now()+seconds*1000;
async function worker(i){
 const role=roles[i%roles.length],cookies=sessions[role];
 while(Date.now()<end){
  for(const p of ROLES[role]){const r=await http("GET",p,{cookies});rec(role+" "+p.split("?")[0],r);}
  await new Promise(r=>setTimeout(r,2000+Math.random()*3000));
 }
}
await Promise.all(Array.from({length:users},(_,i)=>worker(i)));
console.log("\nendpoint | requests | ok | bad | p50 ms | p95 ms | max ms | codes");
for(const [k,s] of [...stats].sort())console.log(`${k} | ${s.ms.length} | ${s.ok} | ${s.bad} | ${pct(s.ms,.5)} | ${pct(s.ms,.95)} | ${Math.round(Math.max(...s.ms))} | ${JSON.stringify(s.codes)}`);
