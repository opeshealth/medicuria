"use client";
// V1500 the drawn "Attachments" card and "Attach" step of a pay record (11-payroll.html ACT.r_attach): files are only ever added;
// a wrong file is withdrawn by a later row that names it. Drawn with the page's own card, list and button styles.
import {Paperclip,Download,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {DwCard,DwEmpty} from "../dw/Dw";
import {PayBtn,usePay} from "./kit";
import {attachPayFile,listPayAttachments,payAttachmentHref,type PayAttachment,type PayRegister} from "../../../lib/hr/pay-attachments";
import {newKey} from "../../../lib/hr/client";
import {unlessLost} from "../../../lib/clinical/server-message";

export const PAY_ATTACH_REGISTER:Record<string,PayRegister|undefined>={advances:"advances","part-month":"part-month",settlement:"settlements",questions:"pay-questions"};

export function PayAttachments({register,recordId,open,onClose}:{register:PayRegister;recordId:string;open:boolean;onClose:()=>void}){
 const {l}=usePay();
 const [items,setItems]=useState<PayAttachment[]|null>(null);const [err,setErr]=useState<string|null>(null);
 const [file,setFile]=useState<File|null>(null);const [note,setNote]=useState("");const [busy,setBusy]=useState(false);const key=useRef(newKey());
 const load=useCallback(async()=>{const r=await listPayAttachments(register,recordId);if(r.ok){setItems(r.data.items??[]);setErr(null);}else setErr(l("Attachments could not be loaded.","Les pièces jointes n’ont pas pu être chargées."));},[register,recordId,l]);
 useEffect(()=>{void load();},[load]);
 /** Adds the chosen file to the record. The key is renewed after a success and when the file or the note changes, so a retry adds it once. */
 const send=async()=>{if(!file)return;setBusy(true);
  const r=await attachPayFile(register,recordId,file,{note,key:key.current});setBusy(false);
  if(r.ok){key.current=newKey();setFile(null);setNote("");onClose();void load();}
  else setErr(r.code==="attachment_too_large"?l("The file is larger than this hospital allows.","Le fichier dépasse la taille permise par l’hôpital."):r.code==="attachment_type_refused"?l("The hospital does not accept this kind of file here.","L’hôpital n’accepte pas ce type de fichier ici."):r.code==="attachment_type_mismatch"?l("The content of this file is not what its name says.","Le contenu de ce fichier ne correspond pas à son type."):unlessLost(r.code,l("en","fr"),l("The file was not attached.","Le fichier n’a pas été joint.")));};
 return <DwCard title={l("Attachments","Pièces jointes")}>
  {err&&<p role="alert">{err}</p>}
  {items&&items.length?<ul>{items.map(a=><li key={a.attachmentId}><a href={payAttachmentHref(register,recordId,a.attachmentId)} download={a.fileName}><Download aria-hidden="true" className="icon-md"/> {a.fileName}</a> · {Math.ceil(a.sizeBytes/1024)} KB · {a.attachedAt.slice(0,16).replace("T"," ")}{a.withdrawsAttachmentId?" · "+l("withdraws an earlier file","retire un fichier précédent"):""}{a.note?` · ${a.note}`:""}</li>)}</ul>
   :<DwEmpty>{l("No file.","Aucun fichier.")}</DwEmpty>}
  {open&&<form onSubmit={e=>{e.preventDefault();void send();}}>
   <label htmlFor="pay-attach-file">{l("File","Fichier")}</label><input id="pay-attach-file" type="file" required onChange={e=>{key.current=newKey();setFile(e.target.files?.[0]??null);}}/>
   <label htmlFor="pay-attach-note">{l("Note","Note")}</label><input id="pay-attach-note" maxLength={300} value={note} onChange={e=>{key.current=newKey();setNote(e.target.value);}}/>
   <PayBtn kind="p" label={l("Attach","Joindre")} icon={Paperclip} busy={busy} reason={file?undefined:l("Choose a file.","Choisissez un fichier.")} onClick={()=>void send()}/>
   <PayBtn label={l("Cancel","Annuler")} icon={X} onClick={onClose}/>
  </form>}
 </DwCard>;
}
