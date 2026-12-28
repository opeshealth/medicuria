"use client";
/**
 * "Sign" on a draft note opened from the Clinical documents list, for the jobs that have no note editor page (the nurse). One note.sign command at
 * the visit's revision read just before; the note service decides whether this person may sign (her own note, the hospital's review rule, her
 * signing right). The command id is kept for the press, so a second press after a lost answer signs nothing twice. The visit's revision is read
 * when the draft is opened, so the press is one call; when the visit changed since (409), it is read again and the signature is asked once more, which
 * is what every press did before. "Signed" is said as soon as the service answers; the list reads itself again behind it.
 */
import {useEffect,useRef,useState} from "react";
import {FileSignature,Loader2} from "lucide-react";
import styles from "./clinical-documents.module.css";
import {csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";

type Lang="en"|"fr";
export const SIGN_OWN_DRAFT_TEXT={
 en:{sign:"Sign",signing:"Signing…",signed:"Signed.",session:"Your session has ended. Sign in again.",
  refused:"Not signed: the hospital asks for a second person's review, or your job has no right to sign this note. Tell the ward manager.",
  conflict:"The visit changed meanwhile. Press Sign again.",lost:"The answer did not arrive. Press Sign again: nothing is signed twice."},
 fr:{sign:"Signer",signing:"Signature en cours…",signed:"Signé.",session:"Votre session a pris fin. Reconnectez-vous.",
  refused:"Non signé : l’hôpital demande la relecture d’une deuxième personne, ou votre poste n’a pas le droit de signer cette note. Prévenez le responsable du service.",
  conflict:"La consultation a changé entre-temps. Appuyez de nouveau sur Signer.",lost:"La réponse n’est pas arrivée. Appuyez de nouveau sur Signer : rien n’est signé deux fois."},
} as const;

export function SignOwnDraft({patientId,encounterId,noteId,lang,onSigned}:{patientId:string;encounterId:string;noteId:string;lang:Lang;onSigned:()=>void}){
 const t=SIGN_OWN_DRAFT_TEXT[lang];
 const [busy,setBusy]=useState(false),[said,setSaid]=useState("");
 const commandId=useRef(uuidV4());
 const alive=useRef(true),pressed=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const base="/api/clinical/longitudinal/"+encodeURIComponent(patientId.toLowerCase())+"/"+encodeURIComponent(encounterId.toLowerCase());
 /** The revision read when the draft was opened; used by one press, never kept after it. A failed read ahead says nothing: the press reads for itself. */
 const ahead=useRef<number|null>(null);
 useEffect(()=>{ahead.current=null;let live=true;
  void fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}})
   .then(r=>r.status===200?r.json() as Promise<{data?:{revision?:number}}>:null)
   .then(j=>{const n=j?.data?.revision;if(live&&typeof n==="number"&&Number.isSafeInteger(n))ahead.current=n;}).catch(()=>{});
  return()=>{live=false;};},[base]);
 async function sign(){
  if(busy||pressed.current)return;
  pressed.current=true;setBusy(true);setSaid("");
  let next:string=t.lost;
  try{
   for(let again=false;;again=true){
    let expectedRevision:number|undefined=again?undefined:ahead.current??undefined;
    const readAhead=expectedRevision!==undefined;ahead.current=null;
    if(!readAhead){
     const read=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
     if(read.status===401){next=t.session;return;}
     const j=read.status===200?await read.json() as {data?:{revision?:number}}:null;
     expectedRevision=j?.data?.revision;
     if(!Number.isSafeInteger(expectedRevision)){next=read.status===403||read.status===404?t.refused:t.lost;return;}
    }
    const r=await fetch(base+"/commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
     body:JSON.stringify({commandId:commandId.current,expectedRevision,operation:"note.sign",inputs:{noteId}})});
    // Said at once: the signature is stored. The list is read again behind this line and cannot take the word back.
    if(r.status===200){next=t.signed;onSigned();return;}
    // A refusal wrote nothing: the next press is a new command. A lost answer keeps the id, so the same signature is asked again.
    if(r.status<500&&r.status!==401)commandId.current=uuidV4();
    // The revision read ahead was out of date: read it now and ask once more.
    if(readAhead&&r.status===409)continue;
    next=r.status===401?t.session:r.status===409?t.conflict:r.status>=500?t.lost:t.refused;
    return;
   }
  }catch{next=t.lost;}
  finally{pressed.current=false;if(alive.current){setSaid(next);setBusy(false);}}
 }
 return <>
  {/* Busy is not disabled: a disabled button turns grey and loses its look. It keeps its colour, a small turning mark and the word "Signing…";
      sign() ignores a second press (the mark it reads is set before the page is drawn again). */}
  <button type="button" className="button-primary" aria-busy={busy||undefined} onClick={()=>void sign()} data-sign-own-draft="">{busy?<Loader2 className={"icon-md "+styles.spin} aria-hidden="true" data-busy-mark=""/>:<FileSignature className="icon-md" aria-hidden="true"/>}{busy?t.signing:t.sign}</button>
  <span role="status" aria-live="polite">{said}</span>
 </>;
}
export default SignOwnDraft;
