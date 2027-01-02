"use client";
/**
 * "Delete staff record" (owner, 28 December 2026). A record made by mistake (a duplicate, the wrong person, a trial entry) that carries no
 * recorded work is removed from every list; the HR service keeps the row, the reason and who did it. A person with recorded work is never
 * deleted: the form says what stands against it and offers "Start exit instead". Never one's own record. Where the hospital asks for a
 * second person, the first one proposes and another approves, here as well.
 */
import {Check,DoorOpen,Trash2,X} from "lucide-react";
import {useRouter} from "next/navigation";
import {useEffect,useRef,useState} from "react";
import {call,newKey,type Failure} from "../../../lib/hr/client";
import {errorKey,translate} from "../../../lib/hr/i18n";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {exitInstead,reasonProblem,workWords} from "../../../lib/hr/people/staff-edit";
import {InFrontDialog} from "../../dashboards/kit";
import {PicksLeft} from "../../identity-and-access/PicksLeft";
import {DwField} from "../dw/Dw";
import {usePeople} from "./Frame";
import {fmtDate} from "./lists";
import styles from "./people.module.css";

type Preview={removable:boolean;own:boolean;groups:string[];secondPersonRequired:boolean;canDecide:boolean;staffVersion:number;
 request:null|{id:string;reason:string;requestedAt:string;version:number}};

export function RemoveStaffRecord({staffId,name,number,onExit,onChanged}:{staffId:string;name:string;number:string;
 /** Opens "Start leaving" for this person; absent when the person has already left. */onExit?:()=>void;onChanged:()=>void}){
 const {t,lang,say}=usePeople(),fr=lang==="fr",router=useRouter();
 const [open,setOpen]=useState(false),[read,setRead]=useState<{phase:"loading"}|{phase:"failed";f:Failure}|{phase:"ready";p:Preview}>({phase:"loading"});
 const [reason,setReason]=useState(""),[note,setNote]=useState(""),[failure,setFailure]=useState<Failure|null>(null),[busy,setBusy]=useState(false);
 const key=useRef(newKey());
 useEffect(()=>{
  if(!open)return;
  const c=new AbortController();setRead({phase:"loading"});setFailure(null);
  void call<Preview>("GET",`staff/${staffId}/removal`,{signal:c.signal}).then(r=>{if(!c.signal.aborted)setRead(r.ok?{phase:"ready",p:r.data}:{phase:"failed",f:r});});
  return()=>c.abort();
 },[open,staffId]);
 const p=read.phase==="ready"?read.p:null;
 // What the service refused at the last moment (somebody recorded work meanwhile) is shown like what it said when the form opened.
 const groups=failure?.code==="staff_has_recorded_work"?failure.details:p?.groups??[];
 const words=(f:Failure)=>translate(lang,errorKey(f.code));
 async function send(path:string,body:Record<string,unknown>,after:(data:{status?:string})=>void){
  if(busy)return;setBusy(true);setFailure(null);
  const r=await call<{status?:string}>("POST",path,{key:key.current,body});
  setBusy(false);
  if(!r.ok){setFailure(r);return;}
  key.current=newKey();after(r.data);
 }
 const gone=()=>{say(t(`Staff record ${number} deleted. Its history stays in the activity log.`,`Fiche ${number} supprimée. Son historique reste dans le journal d’activité.`));setOpen(false);router.push(HR_PATH.staff);};
 const remove=()=>void send(`staff/${staffId}/removal`,{expectedVersion:p!.staffVersion,reason:reason.trim()},d=>{
  if(d.status==="PROPOSED"){say(t("Deletion proposed. Another person must approve it.","Suppression proposée. Une autre personne doit l’approuver."));setOpen(false);onChanged();}else gone();});
 const decide=(approve:boolean)=>void send(`staff-removals/${p!.request!.id}/decision`,{expectedVersion:p!.request!.version,approve,note:note.trim()||null},d=>{
  if(d.status==="REMOVED")gone();else{say(t("Deletion refused. The record stays.","Suppression refusée. La fiche reste."));setOpen(false);onChanged();}});
 const noReason=reasonProblem(reason)?t("Give the reason (5 letters or more).","Indiquez le motif (5 lettres ou plus)."):null;
 const noNote=note.trim().length<5?t("To refuse, give the reason (5 letters or more).","Pour refuser, indiquez le motif (5 lettres ou plus)."):null;

 return <>
  <button type="button" className={`button-secondary b ${styles.dangerLine}`} aria-haspopup="dialog" onClick={()=>{setReason("");setNote("");key.current=newKey();setOpen(true);}}><Trash2 aria-hidden="true"/><span>{t("Delete staff record","Supprimer la fiche")}</span></button>
  <InFrontDialog open={open} onClose={()=>setOpen(false)} title={t("Delete staff record","Supprimer la fiche")} icon={Trash2} lang={lang} busy={busy} description={`${name} · ${number}`}>
   <p className="fnote">{t("Only a record made by mistake is deleted. Staff with recorded work are closed through Exit and their records are kept.","Seule une fiche créée par erreur est supprimée. Le personnel ayant du travail enregistré est clôturé par la procédure de départ et ses dossiers sont conservés.")}</p>
   {read.phase==="loading"&&<p className="fnote" role="status">{t("Checking what is recorded for this person…","Vérification de ce qui est enregistré pour cette personne…")}</p>}
   {read.phase==="failed"&&<p className={styles.err} role="alert">{read.f.kind==="forbidden"?t("Your job may not delete a staff record.","Votre poste ne permet pas de supprimer une fiche."):read.f.kind==="notfound"?t("This record is no longer there.","Cette fiche n’existe plus."):t("The HR service did not answer. Close and try again.","Le service RH n’a pas répondu. Fermez et réessayez.")}</p>}
   {p?.own&&<p className={styles.err} role="alert">{t("Nobody deletes their own staff record. Ask a colleague.","Personne ne supprime sa propre fiche. Demandez à un collègue.")}</p>}
   {p&&!p.own&&groups.length>0&&<div role="alert">
    <p className={styles.err}><b>{t(`${name} cannot be deleted. Recorded for this person:`,`${name} ne peut pas être supprimé(e). Enregistré pour cette personne :`)}</b></p>
    <ul className={styles.plain}>{workWords(groups,fr).map(w=><li key={w}>{w}</li>)}</ul>
    {exitInstead(groups)&&onExit&&<button type="button" className="button-primary b" onClick={()=>{setOpen(false);onExit();}}><DoorOpen aria-hidden="true"/><span>{t("Start exit instead","Lancer plutôt le départ")}</span></button>}
   </div>}
   {p&&!p.own&&groups.length===0&&p.request&&<form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
    <p><b>{t("The deletion of this record was proposed on ","La suppression de cette fiche a été proposée le ")}{fmtDate(p.request.requestedAt.slice(0,10),lang)}.</b> {t("Reason: ","Motif : ")}{p.request.reason}</p>
    {p.canDecide?<>
     <PicksLeft kind="staff" of={number} lang={lang}/>
     <DwField label={t("Note (needed to refuse)","Note (nécessaire pour refuser)")}><textarea rows={2} maxLength={300} value={note} onChange={e=>{setNote(e.target.value);setFailure(null);}}/></DwField>
     {failure&&<p className={styles.err} role="alert">{words(failure)}</p>}
     <div className="cx-row"><button type="button" className="button-danger b" disabled={busy} onClick={()=>decide(true)}><Check aria-hidden="true"/><span>{t("Approve and delete","Approuver et supprimer")}</span></button>
      <button type="button" className="button-secondary b" disabled={busy||!!noNote} title={noNote??undefined} onClick={()=>decide(false)}><X aria-hidden="true"/><span>{t("Refuse","Refuser")}</span></button></div>
    </>:<p className="fnote">{t("It waits for another person: whoever proposed it cannot approve it.","Elle attend une autre personne : son auteur ne peut pas l’approuver.")}</p>}
   </form>}
   {p&&!p.own&&groups.length===0&&!p.request&&<form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();if(!noReason)remove();}}>
    <p>{t(`Delete the record of ${name} (${number})? It leaves every list. Its staff ID is not given to anybody else, and its sign-in, if it has one, is closed.`,`Supprimer la fiche de ${name} (${number}) ? Elle quitte toutes les listes. Son matricule n’est donné à personne d’autre et son accès, s’il existe, est fermé.`)}</p>
    <PicksLeft kind="staff" of={number} lang={lang}/>
    <DwField required label={t("Reason (for example: duplicate of another record)","Motif (par exemple : doublon d’une autre fiche)")}><textarea rows={3} maxLength={500} value={reason} onChange={e=>{setReason(e.target.value);setFailure(null);}}/></DwField>
    {p.secondPersonRequired&&<p className="fnote">{t("This hospital asks for a second person: your request is a proposal that another person approves.","Cet hôpital demande une seconde personne : votre demande est une proposition qu’une autre personne approuve.")}</p>}
    {failure&&<p className={styles.err} role="alert">{words(failure)}</p>}
    <button type="submit" className="button-danger b wide" disabled={busy||!!noReason} aria-describedby={noReason?"hrp-remove-reason":undefined}><Trash2 aria-hidden="true"/><span>{p.secondPersonRequired?t("Propose the deletion","Proposer la suppression"):t("Delete staff record","Supprimer la fiche")}</span></button>
    {noReason&&<p id="hrp-remove-reason" className={styles.reason}>{noReason}</p>}
   </form>}
  </InFrontDialog>
 </>;
}
