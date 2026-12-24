"use client";
/**
 * Files of the patient's own conversation (portal V350): listed as links and attached through the portal, which checks the thread is
 * the patient's own and keeps the file in the hospital document store on the backup server or drive (operations V1140).
 */
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {FileText,Paperclip} from "lucide-react";
import {pcall} from "../../lib/patient-portal/patient-client";
import {uuidV4} from "../../lib/uuid";
import {documentError,sizeText} from "../../lib/document-store/client";

type Doc={documentId:string;fileName:string;mediaType:string;sizeBytes:number;retracts:string|null;retracted:boolean};
type List={documents?:Doc[];maxBytes?:number;mediaTypes?:string[];storeReady?:boolean};
const T={
 en:{title:"Files",none:"No file in this conversation.",add:"Attach a file",adding:"Sending the file…",stored:"File attached.",limit:"Up to {size}.",retry:"Retry",retracted:"Retracted"},
 fr:{title:"Fichiers",none:"Aucun fichier dans cette conversation.",add:"Joindre un fichier",adding:"Envoi du fichier…",stored:"Fichier joint.",limit:"Jusqu’à {size}.",retry:"Réessayer",retracted:"Retiré"}
} as const;
const UUIDRE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function hex(buf:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf))).map(b=>b.toString(16).padStart(2,"0")).join("");}
function b64(buf:ArrayBuffer){let s="";const b=new Uint8Array(buf);for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000));return btoa(s);}

/** Files of one conversation. An upload without an answer is repeated under the same key, so the file is stored once. */
export function PortalThreadFiles({thread,subject,lang,canAttach,offline}:{thread:string;subject?:string;lang:"en"|"fr";canAttach:boolean;offline?:boolean}){
 const t=T[lang];const id=useId();const input=useRef<HTMLInputElement>(null);const intent=useRef<{sig:string;key:string}|null>(null);
 const [list,setList]=useState<List|null>(null),[problem,setProblem]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const q=subject?{subject}:undefined;
 const load=useCallback(async()=>{
  setProblem("");
  const r=await pcall<List>("GET","threads/"+thread+"/files",{query:q});
  if(r.ok){setList(r.data);if(r.data.storeReady===false)setProblem(documentError("document_store_not_configured",lang));}
  else setProblem(documentError(r.code,lang));
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[thread,subject,lang]);
 useEffect(()=>{if(UUIDRE.test(thread))void load();},[load,thread]);
 const onFile=async(file?:File)=>{
  if(!file||!list)return;
  setNotice("");setProblem("");
  if(list.maxBytes&&file.size>list.maxBytes){setProblem(documentError("document_too_large",lang));return;}
  if(list.mediaTypes?.length&&!list.mediaTypes.includes((file.type||"").toLowerCase())){setProblem(documentError("document_type_refused",lang));return;}
  setBusy(true);
  const buf=await file.arrayBuffer();const sha=await hex(buf);const sig=thread+"|"+sha+"|"+file.name;
  if(!intent.current||intent.current.sig!==sig)intent.current={sig,key:uuidV4()};
  const r=await pcall<Doc>("POST","threads/"+thread+"/files",{query:q,key:intent.current.key,
   body:{fileName:file.name.replace(/[\\/\u0000-\u001f]/g,"_").slice(0,200)||"file",mediaType:(file.type||"application/octet-stream").toLowerCase(),contentBase64:b64(buf),contentSha256:sha}});
  setBusy(false);if(input.current)input.current.value="";
  if(!r.ok){if(r.status>0&&r.status<500&&r.status!==401)intent.current=null;setProblem(documentError(r.code,lang));return;}
  intent.current=null;setNotice(t.stored);void load();
 };
 const docs=(list?.documents??[]).filter(d=>UUIDRE.test(d.documentId)&&!d.retracts);
 const href=(d:string)=>"/api/patient-portal/patient/threads/"+thread+"/files/"+d+(subject?"?subject="+encodeURIComponent(subject):"");
 return <div data-document-store="portal-message">
  <h3>{t.title}</h3>
  {docs.length?<ul>{docs.map(d=><li key={d.documentId}><FileText size={16} strokeWidth={1.75} aria-hidden="true"/> <a href={href(d.documentId)} download={d.fileName}>{d.fileName}</a> <small>({sizeText(d.sizeBytes,lang)})</small>{d.retracted&&<> · <strong>{t.retracted}</strong></>}</li>)}</ul>
   :list&&<p><small>{t.none}</small></p>}
  {canAttach&&<label htmlFor={id}><span><Paperclip size={16} strokeWidth={1.75} aria-hidden="true"/> {t.add}</span>
   <input ref={input} id={id} type="file" accept={list?.mediaTypes?.join(",")||undefined} disabled={busy||offline||!list||list.storeReady===false} aria-describedby={id+"-h"} onChange={e=>void onFile(e.target.files?.[0])}/></label>}
  {canAttach&&list&&<p id={id+"-h"}><small>{t.limit.replace("{size}",sizeText(list.maxBytes??0,lang))}</small></p>}
  <p role="status" aria-live="polite"><small>{busy?t.adding:notice}</small></p>
  {problem&&<p role="alert"><small>{problem}</small> <button type="button" onClick={()=>void load()}>{t.retry}</button></p>}
 </div>;
}
