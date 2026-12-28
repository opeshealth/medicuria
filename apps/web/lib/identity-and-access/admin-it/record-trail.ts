/**
 * Attachments, "Correct details" and the added-to history of every drawing 15 record page (operations service, V1240,
 * contracts/openapi/medicuria-operations-admin-records-v1.yaml). The record's own module keeps its state; this keeps what was attached
 * and what was corrected and why. One command id per intent, so a retry after a lost reply records nothing twice.
 */
import {call as operations,OperationsError} from "../../facility-configuration/api";
import {uuidV4} from "../../uuid";
import type {LogLine} from "./model.ts";

export type TrailFile={id:string;name:string;size:number;at:string;by:string;withdrawn:boolean};
export type Trail={files:TrailFile[];log:{at:string;by:string;what:"attached"|"corrected";note:string;values:Record<string,string>}[];maxBytes:number};
type Raw={attachments?:{attachmentId:string;fileName:string;sizeBytes:number;withdraws:string|null;attachedBy:string;attachedAt:string;note:string|null}[];
 corrections?:{correctionId:string;corrected:Record<string,string>;reason:string;correctedBy:string;correctedAt:string}[];maxBytes?:number};

/** The register code of a drawn page: lower case words joined by "-". */
export const registerCode=(page:string)=>page.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,48)||"record";
/** A record key the service accepts (letters, digits and . _ : -, at most 80; the proxy refuses an encoded path); anything else is hashed into that alphabet. */
export const recordRef=(key:string)=>/^[A-Za-z0-9._:-]{1,80}$/.test(key)?key:"h-"+Array.from(key).reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))>>>0,7).toString(36)+"-"+key.replace(/[^A-Za-z0-9._:-]/g,"").slice(0,60);
const base=(page:string,key:string)=>"admin-records/"+registerCode(page)+"/"+recordRef(key);

export function shape(raw:Raw):Trail{
 const withdrawn=new Set((raw.attachments??[]).map(a=>a.withdraws).filter((x):x is string=>!!x));
 const files=(raw.attachments??[]).filter(a=>!a.withdraws).map(a=>({id:a.attachmentId,name:a.fileName,size:a.sizeBytes,at:a.attachedAt,by:a.attachedBy,withdrawn:withdrawn.has(a.attachmentId)}));
 const log=[...(raw.attachments??[]).map(a=>({at:a.attachedAt,by:a.attachedBy,what:"attached" as const,note:a.fileName+(a.note?" · "+a.note:""),values:{}})),
  ...(raw.corrections??[]).map(c=>({at:c.correctedAt,by:c.correctedBy,what:"corrected" as const,note:c.reason,values:c.corrected??{}}))]
  .sort((x,y)=>y.at.localeCompare(x.at));
 return {files,log,maxBytes:raw.maxBytes??0};
}
export async function readTrail(page:string,key:string):Promise<{ok:true;trail:Trail}|{ok:false;code:string}>{
 try{return {ok:true,trail:shape(await operations<Raw>(base(page,key)))};}
 catch(e){return {ok:false,code:e instanceof OperationsError?e.message:"unavailable"};}
}
export const fileHref=(page:string,key:string,id:string)=>"/api/operations/proxy/"+base(page,key)+"/attachments/"+encodeURIComponent(id);

const intents=new Map<string,string>();
const once=(intent:string)=>{let c=intents.get(intent);if(!c){c=uuidV4();intents.set(intent,c);}return c;};
async function post(intent:string,path:string,body:Record<string,unknown>):Promise<{ok:true}|{ok:false;code:string}>{
 try{await operations(path,{method:"POST",body:{...body,commandId:once(intent)}});intents.delete(intent);return {ok:true};}
 catch(e){const code=e instanceof OperationsError?e.message:"unavailable";if(!/unavailable|answer_lost|^5/.test(code))intents.delete(intent);return {ok:false,code};}
}
async function hex(buf:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf))).map(b=>b.toString(16).padStart(2,"0")).join("");}
function b64(buf:ArrayBuffer){let s="";const b=new Uint8Array(buf);for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000));return btoa(s);}

export async function attachFile(page:string,key:string,file:File,maxBytes?:number){
 if(!file||!file.size)return {ok:false as const,code:"file"};
 if(maxBytes&&file.size>maxBytes)return {ok:false as const,code:"attachment_too_large"};
 const buf=await file.arrayBuffer();
 const digest=await hex(buf);
 return post("attach|"+page+"|"+key+"|"+digest+"|"+file.name,base(page,key)+"/attachments",
  {fileName:file.name.replace(/[\\/]/g,"_").slice(0,200),contentType:file.type||"application/octet-stream",contentBase64:b64(buf),contentSha256:digest});
}
/** Typed text on one line: the service refuses a value or a reason holding a line break or a tab, and the form's boxes let people type both. */
const oneLine=(v:string)=>v.replace(/[\r\n\t]+/g," ").trim();
export async function correctRecord(page:string,key:string,values:Record<string,unknown>,reason:string){
 const corrected:Record<string,string>={};
 for(const [k,v] of Object.entries(values)){if(k==="why"||k==="ok"||!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(k))continue;if(typeof v==="string"&&v.trim())corrected[k]=oneLine(v).slice(0,500);}
 if(!Object.keys(corrected).length)return {ok:false as const,code:"nothing_corrected"};
 const why=oneLine(reason);
 if(why.length<5)return {ok:false as const,code:"reason"};
 return post("correct|"+page+"|"+key+"|"+JSON.stringify(corrected)+"|"+why,base(page,key)+"/corrections",{corrected,reason:why.slice(0,500)});
}
/** History lines in the record page's own shape: newest first. */
export function trailLines(t:Trail,lang:"en"|"fr",who:(id:unknown)=>string,when:(iso:string)=>string,label:(k:string)=>string,say:(k:string,v:string)=>string=(_k,v)=>v):LogLine[]{
 return t.log.map(l=>({at:when(l.at),by:who(l.by),
  what:l.what==="attached"?(lang==="fr"?"Fichier joint":"File attached"):(lang==="fr"?"Détails corrigés":"Details corrected")+(Object.keys(l.values).length?" ("+Object.entries(l.values).map(([k,v])=>label(k)+": "+say(k,v)).join("; ")+")":""),
  note:l.note||undefined}));
}
