// SYNTHETIC demo only. Shared sign-in and HTTP helpers for the load tools.
import {request} from "node:https";
export const WEB="medicuria.hospital",PORT=13443;
process.env.NODE_TLS_REJECT_UNAUTHORIZED="0";
export function http(method,path,{cookies="",body,headers={}}={}){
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
export const jar=(h,old="")=>{const m=new Map(old.split("; ").filter(Boolean).map(c=>[c.split("=")[0],c]));for(const c of h["set-cookie"]??[])m.set(c.split("=")[0],c.split(";")[0]);return [...m.values()].join("; ");};
export async function login(role){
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
export const csrf=c=>{const v=c.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";};
export const uuid=()=>crypto.randomUUID();
/** POST JSON the way the browser does: csrf header plus an idempotency key. */
export const post=(cookies,path,obj,key=uuid())=>http("POST",path,{cookies,body:JSON.stringify(obj??{}),headers:{"Content-Type":"application/json","x-synq-ops-csrf":csrf(cookies),"Idempotency-Key":key}});
export const pct=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return s.length?Math.round(s[Math.min(s.length-1,Math.floor(s.length*p))]):0;};
