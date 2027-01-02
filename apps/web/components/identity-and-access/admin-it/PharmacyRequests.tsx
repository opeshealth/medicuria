"use client";
/** "Requests from the pharmacy": what the pharmacy asked the administrator to change for a colleague. The administrator makes the change on the staff account, then says here what was done, which closes the request. */
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {Dw15} from "../../drawn/Dw15";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {serverMessage} from "../../../lib/clinical/server-message";
import {showTime} from "../../../lib/facility-profile";
import {TEXT} from "../../../lib/identity-and-access/admin-it/text";
import type {Lang} from "../../../lib/identity-and-access/admin-it/model";
import {printRegister} from "../../print/print-register";
import {useSavedNotice} from "../../ui/SavedNotice";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {useWho} from "../AccessFrame";
import {Btn,Dialog,Empty,Head,PhaseMessage,Toast} from "./ui";
import {pageHref} from "./nav";
import {useMayWork} from "./use-work";
import {answerFits,answerPharmacyRequest,readPharmacyRequests,type PharmacyRequest} from "./pharmacy-requests";
import type {Phase} from "./useAdminData";
import css from "./admin-it.module.css";

export type PharmacyRead={phase:Exclude<Phase,"none">;items:PharmacyRequest[]};
/** The requests, read again every 30 seconds. `on` is false for a person known not to answer them: nothing is asked then. */
export function usePharmacyRequests(on=true):PharmacyRead&{reload:()=>void;retry:()=>void}{
 const [read,setRead]=useState<PharmacyRead>({phase:"loading",items:[]});
 const load=useCallback(async(quiet:boolean)=>{
  if(!on)return;
  const r=await readPharmacyRequests();
  // A quiet read that fails leaves the list as it was; the next one tries again.
  if(r.phase==="ready"||!quiet)setRead(r);
 },[on]);
 useEffect(()=>{void load(false);},[load]);
 useAutoRefresh(()=>load(true),true);
 return {...read,phase:on?read.phase:"forbidden",reload:()=>void load(true),retry:()=>void load(false)};
}

/** What the pharmacy service refuses, in words; every other code has its words in serverMessage. */
const REFUSED:Record<string,readonly [string,string]>={
 self_approval_denied:["You sent this request, so another person must close it.","Vous avez envoyé cette demande : une autre personne doit la clore."],
 capability_denied:["Your job does not allow you to close this request.","Votre poste ne permet pas de clore cette demande."],
 invalid_transition:["Someone has already closed this request. The list is up to date again.","Quelqu’un a déjà clos cette demande. La liste est de nouveau à jour."],
};
const refused=(code:string,lang:Lang)=>REFUSED[code]?.[lang==="fr"?1:0]??serverMessage(code,lang);

export function PharmacyRequestsPage(){
 const [shell]=useShellLanguage();const lang:Lang=shell==="fr"?"fr":"en",t=TEXT[lang];
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const list=usePharmacyRequests(),who=useWho(lang),me=useCurrentStaff(),mayAnswer=useMayWork()("pharmacy.close");
 const router=useRouter(),asked=useSearchParams().get("record");
 const [closed,setClosed]=useState(false);
 const [open,setOpen]=useState<string|null>(asked);
 const notice=useSavedNotice();
 const title=say("Requests from the pharmacy","Demandes de la pharmacie");
 const waiting=list.items.filter(r=>r.status==="SENT"),answered=list.items.filter(r=>r.status==="CLOSED"),shown=closed?answered:waiting;
 const opened=list.items.find(r=>r.requestId===open)??null;
 return <Dw15 className={css.root}>
  <Head icon="pill" title={title} sub={say("The pharmacy asks for a change to a colleague’s access. Make the change on the staff account, then say here what was done.","La pharmacie demande un changement d’accès pour un collègue. Faites-le sur le compte du personnel, puis indiquez ici ce qui a été fait.")}
   acts={<><Btn label={say("Staff accounts","Comptes du personnel")} icon="users" onClick={()=>router.push(pageHref("accounts"))}/>
    {list.phase==="ready"&&<Btn label={t.printList} icon="printer" haspopup disabled={!shown.length} onClick={()=>printRegister({title,filters:[closed?say("Closed","Closes"):say("Waiting","En attente")],table:{columns:[say("Staff member","Membre du personnel"),say("Change asked","Changement demandé"),say("Asked by","Demandé par"),t.when],
     rows:shown.map(r=>[who(r.staffRef),r.changeAsked,who(r.requestedBy),showTime(r.requestedAt)])}},lang)}/>}</>}/>
  {list.phase!=="ready"?<PhaseMessage phase={list.phase} lang={lang} onRetry={list.retry}/>:<div className="cx-card cx-list">
   <div className="cx-chips" role="group" aria-label={title}>
    <button type="button" aria-pressed={!closed} onClick={()=>setClosed(false)}>{say("Waiting","En attente")}<em>{waiting.length}</em></button>
    <button type="button" aria-pressed={closed} onClick={()=>setClosed(true)}>{say("Closed","Closes")}<em>{answered.length}</em></button>
   </div>
   {shown.length?<div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{title}</caption>
    <thead><tr><th scope="col">{say("Staff member","Membre du personnel")}</th><th scope="col">{say("Change asked","Changement demandé")}</th><th scope="col">{say("Asked by","Demandé par")}</th><th scope="col">{t.when}</th><th scope="col"><span className="visually-hidden">{t.open}</span></th></tr></thead>
    <tbody>{shown.map(r=><tr key={r.requestId}>
     <td data-l={say("Staff member","Membre du personnel")}><div><b>{who(r.staffRef)}</b></div></td>
     <td data-l={say("Change asked","Changement demandé")}><div>{r.changeAsked}</div></td>
     <td data-l={say("Asked by","Demandé par")}><div>{who(r.requestedBy)}</div></td>
     <td data-l={t.when}><div>{showTime(r.requestedAt)}</div></td>
     <td><div>{r.status==="SENT"&&mayAnswer&&r.requestedBy!==me?<Btn primary label={say("Answer","Répondre")} icon="check" haspopup onClick={()=>{notice.clear();setOpen(r.requestId);}}/>
      :<Btn label={t.open} icon="eye" haspopup onClick={()=>{notice.clear();setOpen(r.requestId);}}/>}</div></td></tr>)}</tbody></table></div>
    :<Empty text={closed?t.nothing:t.nothingWaiting}/>}
   {/* The service sends the 200 most recent, waiting ones first. */}
   {list.items.length>=200&&<p className="note">{say("The 200 most recent requests are shown.","Les 200 demandes les plus récentes sont affichées.")}</p>}
  </div>}
  {opened&&<RequestDialog key={opened.requestId} request={opened} lang={lang} who={who} blocked={opened.status!=="SENT"?null:!mayAnswer?refused("capability_denied",lang):opened.requestedBy===me?refused("self_approval_denied",lang):null}
   onClose={()=>setOpen(null)} onStale={list.reload} onDone={()=>{setOpen(null);notice.say(say("Request closed. The pharmacy sees your answer.","Demande close. La pharmacie voit votre réponse."));list.reload();}}/>}
  <Toast notice={notice}/>
 </Dw15>;
}

/** One request: what was asked and, while it waits, the answer that closes it. */
function RequestDialog({request:r,lang,who,blocked,onClose,onDone,onStale}:{request:PharmacyRequest;lang:Lang;who:(id:unknown)=>string;blocked:string|null;onClose:()=>void;onDone:()=>void;onStale:()=>void}){
 const t=TEXT[lang],say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [note,setNote]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const send=async(e:FormEvent)=>{
  e.preventDefault();
  if(busy)return;
  if(!answerFits(note)){setError(say("Say what was done (3 to 1000 characters).","Indiquez ce qui a été fait (3 à 1000 caractères)."));return;}
  setBusy(true);setError("");
  const x=await answerPharmacyRequest(r.requestId,note.trim());
  setBusy(false);
  if(x.ok){onDone();return;}
  setError(refused(x.code,lang));
  if(x.code==="invalid_transition")onStale();
 };
 const facts:[string,string][]=[[say("Staff member","Membre du personnel"),who(r.staffRef)],[say("Change asked","Changement demandé"),r.changeAsked],[say("Asked by","Demandé par"),who(r.requestedBy)+" · "+showTime(r.requestedAt)],
  ...(r.status==="CLOSED"?[[say("What was done","Ce qui a été fait"),r.closeNote??"—"],[say("Closed by","Close par"),who(r.closedBy)+(r.closedAt?" · "+showTime(r.closedAt):"")]] as [string,string][]:[])];
 return <Dialog title={say("Request from the pharmacy","Demande de la pharmacie")} onClose={onClose} closeLabel={t.close}>
  <dl className="cx-kv">{facts.map(([k,v])=><div key={k} style={{display:"contents"}}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  {blocked&&<p className="note" role="note">{blocked}</p>}
  {r.status==="SENT"&&!blocked&&<form className="cx-form" noValidate onSubmit={e=>void send(e)}>
   <label><span>{say("What was done","Ce qui a été fait")} *</span><textarea rows={3} maxLength={1000} value={note} aria-required aria-invalid={error?true:undefined} aria-describedby={error?"pharmacy-request-said":undefined} onChange={e=>{setNote(e.target.value);setError("");}}/></label>
   <p id="pharmacy-request-said" role="alert" className={css.formError}>{error}</p>
   <Btn primary type="submit" label={busy?t.sending:say("Send the answer and close","Envoyer la réponse et clore")} icon="check" disabled={busy}/>
  </form>}
 </Dialog>;
}
