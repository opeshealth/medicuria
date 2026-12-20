// V1500 attachments of a pay record (drawing 11-payroll.html ACT.r_attach): list through the M24 JSON proxy, upload and download through
// app/api/hr/pay-attachments (larger body, binary reply). Add-only: a wrong file is withdrawn by a later attachment that names it.
import {call,csrf,newKey,type Result} from "./client";

export type PayRegister="runs"|"adjustments"|"advances"|"settlements"|"declarations"|"periods"|"payments"|"part-month"|"pay-questions";
export type PayAttachment={attachmentId:string;fileName:string;contentType:string;sizeBytes:number;contentSha256:string;withdrawsAttachmentId:string|null;note:string|null;attachedAt:string};
export const listPayAttachments=(register:PayRegister,ref:string,signal?:AbortSignal)=>
 call<{items:PayAttachment[];maxBytes:number}>("GET",`pay-attachments/${register}/${encodeURIComponent(ref)}`,{signal});
export const payAttachmentHref=(register:PayRegister,ref:string,id:string)=>`/api/hr/pay-attachments/${register}/${encodeURIComponent(ref)}/${id}/file`;

/** The file as base64 and its SHA-256 (the service checks both). */
async function encode(file:File):Promise<{b64:string;sha:string}>{
 const buf=await file.arrayBuffer();
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf))).map(b=>b.toString(16).padStart(2,"0")).join("");
 let bin="";const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=0x8000)bin+=String.fromCharCode(...u.subarray(i,i+0x8000));
 return {b64:btoa(bin),sha};
}
export async function attachPayFile(register:PayRegister,ref:string,file:File,o:{note?:string;withdraws?:string;key?:string}={}):Promise<Result<PayAttachment>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,kind:"offline",status:0,code:"offline",details:[]};
 const {b64,sha}=await encode(file);
 const type=/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(file.type)?file.type:"application/octet-stream";
 try{
  const res=await fetch(`/api/hr/pay-attachments/${register}/${encodeURIComponent(ref)}`,{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":o.key??newKey(),"x-synq-ops-csrf":csrf()},
   body:JSON.stringify({fileName:file.name,contentType:type,contentBase64:b64,contentSha256:sha,withdraws:o.withdraws??null,note:o.note?.trim()||null})});
  let json:any=null;try{json=await res.json();}catch{/* treated as unavailable */}
  if(res.ok)return {ok:true,status:res.status,data:json as PayAttachment};
  return {ok:false,kind:res.status===403?"forbidden":res.status===422||res.status===400?"invalid":"unavailable",status:res.status,code:typeof json?.error==="string"?json.error:"hr_unavailable",details:Array.isArray(json?.details)?json.details.map(String):[]} as any;
 }catch{return {ok:false,kind:"unavailable",status:0,code:"hr_unavailable",details:[]} as any;}
}
