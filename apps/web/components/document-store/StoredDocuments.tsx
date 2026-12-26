"use client";
/**
 * Images and attachments of one subject, kept in the document store on the hospital's backup server or drive (operations V1140).
 * Lists the stored files as links (no viewer: a file opens or downloads as it is), and stores a new one. Used by the portal message
 * thread, the emergency case, the incident report and the imaging request. It takes the look of the screen around it: no new styles.
 */
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {FileText,Image as ImageIcon,Paperclip} from "lucide-react";
import {checkFile,documentError,documentHref,listDocuments,sizeText,storeDocument,validSubject,type DocumentList,type DocumentOwner} from "../../lib/document-store/client";

const T={
 en:{loading:"Loading files…",none:"No file is stored yet.",add:"Attach a file",adding:"Storing the file…",stored:"Stored on the hospital backup store.",
  retracted:"Retracted",noSubject:"Save first: files are attached once this record exists.",limit:"Up to {size}. Kept on the hospital backup store.",retry:"Retry",
  list:"Stored files"},
 fr:{loading:"Chargement des fichiers…",none:"Aucun fichier n’est encore conservé.",add:"Joindre un fichier",adding:"Conservation du fichier…",stored:"Conservé sur le stockage de sauvegarde de l’hôpital.",
  retracted:"Retiré",noSubject:"Enregistrez d’abord : les fichiers se joignent une fois l’enregistrement créé.",limit:"Jusqu’à {size}. Conservé sur le stockage de sauvegarde de l’hôpital.",retry:"Réessayer",
  list:"Fichiers conservés"}
} as const;

export function StoredDocuments({owner,subject,lang,label,accept,readOnly,onStored}:{owner:DocumentOwner;subject:string|null|undefined;lang:"en"|"fr";
 label?:string;accept?:string;readOnly?:boolean;onStored?:(count:number)=>void}){
 const t=T[lang];const id=useId();const input=useRef<HTMLInputElement>(null);
 const ok=!!subject&&validSubject(subject);
 const [list,setList]=useState<DocumentList|null>(null);const [problem,setProblem]=useState("");const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 const place=owner+"|"+(subject??""),shownFor=useRef(place);
 const load=useCallback(async()=>{
  if(!ok)return;
  // The files of the record that was open before are never shown under this one, not even while reading or after a failure.
  if(shownFor.current!==place){shownFor.current=place;setList(null);setNotice("");}
  setProblem("");
  const r=await listDocuments(owner,subject!);
  if(shownFor.current!==place)return;
  if(r.ok){setList(r.list);if(!r.list.storeReady)setProblem(documentError("document_store_not_configured",lang));}
  else setProblem(documentError(r.code,lang));
 },[ok,owner,subject,lang,place]);
 useEffect(()=>{void load();},[load]);
 if(!ok)return <p className="fnote">{t.noSubject}</p>;
 const onFile=async(file:File|undefined)=>{
  if(!file||!list)return;
  setNotice("");
  const local=checkFile(file,list);
  if(local){setProblem(documentError(local,lang));return;}
  setBusy(true);setProblem("");
  const r=await storeDocument(owner,subject!,file);
  setBusy(false);
  if(shownFor.current!==place)return;   // stored for the record that was open; another one is on screen now
  if(input.current)input.current.value="";
  if(!r.ok){setProblem(documentError(r.code,lang));return;}
  setNotice(t.stored);
  await load();
  onStored?.((list.documents.length)+1);
 };
 const shown=list?.documents.filter(d=>!d.retracts&&d.fileName)??[];
 return <div data-document-store={owner}>
  {!readOnly&&<label htmlFor={id}>
   <span><Paperclip size={16} strokeWidth={1.75} aria-hidden="true"/> {label??t.add}</span>
   <input ref={input} id={id} type="file" accept={accept??(list?.mediaTypes.join(",")||undefined)} disabled={busy||!list||!list.storeReady}
    aria-describedby={id+"-hint"} onChange={e=>void onFile(e.target.files?.[0])}/>
  </label>}
  {!readOnly&&list&&<p id={id+"-hint"} className="fnote">{t.limit.replace("{size}",sizeText(list.maxBytes,lang))}</p>}
  <p role="status" aria-live="polite" className="fnote">{busy?t.adding:notice}</p>
  {problem&&<p role="alert" className="fnote">{problem} {!busy&&<button type="button" onClick={()=>void load()}>{t.retry}</button>}</p>}
  {list===null&&!problem&&<p className="fnote">{t.loading}</p>}
  {list&&(shown.length?<ul aria-label={t.list}>{shown.map(d=><li key={d.documentId}>
   {d.mediaType?.startsWith("image/")?<ImageIcon size={16} strokeWidth={1.75} aria-hidden="true"/>:<FileText size={16} strokeWidth={1.75} aria-hidden="true"/>}{" "}
   <a href={documentHref(d.documentId)} download={d.fileName??undefined}>{d.fileName}</a> <span className="tabular">({sizeText(d.sizeBytes,lang)})</span>
   {d.retracted&&<> · <strong>{t.retracted}</strong></>}
  </li>)}</ul>:<p className="fnote">{t.none}</p>)}
 </div>;
}
