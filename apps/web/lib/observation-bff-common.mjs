/** Shared strict-BFF helpers for the M06 observation command and governance routes (no scope from the browser). */
import {csrfMatches} from "./clinical-csrf.mjs";
import {reject} from "./clinical-cell.mjs";
import {demoLoginEnabled} from "./demo-login.mjs";
export async function readBoundedJson(request,max){
 if(!request.body)return null;
 const len=request.headers.get("content-length");
 if(len!==null&&(!/^\d{1,6}$/.test(len)||Number(len)>max))return null;
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(r.value);}}
 catch{return null;}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let o=0;for(const c of chunks){all.set(c,o);o+=c.length;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));}catch{return null;}
}
/** Returns a Response to refuse with, or null when origin and content type are acceptable for a mutating request. */
export function mutationPreflight(request,env){
 const o=request.headers.get("origin");
 let originOk=false;
 if(demoLoginEnabled(env)&&o){
  const host=request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()||request.headers.get("host")?.trim();
  try{if(host&&new URL(o).host===host)originOk=true;}catch{/* invalid origin */}
 }
 if(!originOk){
  let web;
  try{
   const u=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin);
   if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))return reject(503,"web_origin_not_configured");
   web=u.origin;
  }catch{return reject(503,"web_origin_not_configured");}
  if(!o||o!==web)return reject(403,"origin_denied");
 }
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 return null;
}
/** Maps an upstream non-success to a non-leaking browser status/code. A code is passed on only when safeFetch matched it against a fixed list. */
export function mapRefusal(status,code){
 if(code&&[409,422,503].includes(status))return reject(status,code);
 if(status===401)return reject(401,"authentication_required");
 if(status===404)return reject(404,"not_found");
 if(status===409)return reject(409,"conflict_or_quarantined");
 if(status===422)return reject(422,"refused");
 return reject(503,"clinical_command_unavailable");
}
