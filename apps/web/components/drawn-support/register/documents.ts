/**
 * "Attach a file" on the blood bank registers (drawing 16, 16-F016): files go to the one document store in operations-core
 * (contracts/openapi/medicuria-operations-document-store-v1.yaml), kept on the hospital's backup server or drive. Owner blood-register,
 * subject blood:<screen>:<record key>. The service checks the permission (documents:read / documents:attach), the facility, the size and
 * media type settings and the SHA-256; nothing is ever deleted. One commandId per intent, so a retry after a lost reply stores one row.
 */
import {csrfHeader} from "../../../lib/clinical-bff";
import {intentIds} from "../../../lib/uuid";
import {BLOOD} from "./connect-blood";
import type {ActResult} from "./types";

const BASE="/api/operations/proxy/documents";
export const OWNER="blood-register";
export type StoredDoc={documentId:string;fileName:string;mediaType:string;sizeBytes:number;uploadedAt:string;retracted?:boolean};
export type DocList={phase:"ready";documents:StoredDoc[];maxBytes:number;mediaTypes:string[];storeReady:boolean}|{phase:"off"|"denied"|"unavailable"};

/** Only the blood bank registers have a document store owner today. */
export const attachable=(screenId:string)=>Object.prototype.hasOwnProperty.call(BLOOD,screenId);
export const subjectOf=(screenId:string,key:string)=>("blood:"+screenId+":"+key).replace(/[^A-Za-z0-9._:|-]/g,"-").slice(0,120);
export const fileHref=(id:string)=>BASE+"/"+encodeURIComponent(id)+"/file";

export async function listDocs(screenId:string,key:string):Promise<DocList>{
 try{
  const q=new URLSearchParams({owner:OWNER,subject:subjectOf(screenId,key)});
  const res=await fetch(BASE+"?"+q.toString(),{cache:"no-store",credentials:"same-origin"});
  if(res.status===403||res.status===401)return {phase:"denied"};
  if(!res.ok)return {phase:"unavailable"};
  const j=await res.json() as {documents?:StoredDoc[];maxBytes?:number;mediaTypes?:string[];storeReady?:boolean};
  return {phase:"ready",documents:Array.isArray(j.documents)?j.documents:[],maxBytes:Number(j.maxBytes)||0,mediaTypes:Array.isArray(j.mediaTypes)?j.mediaTypes:[],storeReady:j.storeReady===true};
 }catch{return {phase:"unavailable"};}
}

const toBase64=(buf:ArrayBuffer)=>{const b=new Uint8Array(buf);let s="";for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000));return btoa(s);};
const hex=(buf:ArrayBuffer)=>[...new Uint8Array(buf)].map(x=>x.toString(16).padStart(2,"0")).join("");
const intents=intentIds();

/** Stores one file on the record, with its SHA-256 fingerprint. */
export async function storeDoc(screenId:string,key:string,file:File,note:string):Promise<ActResult>{
 const subject=subjectOf(screenId,key);
 const bytes=await file.arrayBuffer();
 const sha=hex(await crypto.subtle.digest("SHA-256",bytes));
 // The same file on the same record is one intent until it is settled: a retry sends the same commandId.
 const intent=["doc",subject,sha,note].join("|"),commandId=intents.id(intent);
 try{
  const res=await fetch(BASE,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json",...csrfHeader()},
   body:JSON.stringify({commandId,owner:OWNER,subject,fileName:file.name.replace(/[\\/\u0000-\u001f]/g,"_").slice(0,200)||"file",
    mediaType:(file.type||"application/octet-stream").toLowerCase(),contentBase64:toBase64(bytes),contentSha256:sha,note:note||null})});
  intents.settle(intent,res.status);
  if(res.ok)return {ok:true};
  let error="";try{const j=await res.json() as {error?:string;code?:string};error=j.error??j.code??"";}catch{/* no body */}
  return {ok:false,error:error||String(res.status),status:res.status};
 // The file was sent: a connection that dropped after that says nothing about whether it was stored.
 }catch{return {ok:false,error:"operations_answer_lost",status:0};}
}
