"use client";
/**
 * The decision on staff account requests, the same for Human Resources and for a second administrator (the hospital's setting decides which of
 * them the server accepts). One request or several: each is sent as its own command and every refusal is told by person. Also the rights of a
 * job in plain words. The server checks the person, the kind of approver and that nobody decides their own request.
 */
import {useId,useState} from "react";
import {Check,CircleCheck,TriangleAlert,X} from "lucide-react";
import {changeText,jobName,jobRights,refusalText,rightsInWords,type AccountJob,type Lang,type Request,type StaffJob} from "../../lib/identity-and-access/staff-accounts";
import {decideRequests,type Outcome} from "../../lib/identity-and-access/staff-hr";

export function JobRights({job,held,lang}:{job:StaffJob|undefined;held:Pick<AccountJob,"name_en"|"name_fr"|"department_head">;lang:Lang}){
 const fr=lang==="fr",rights=rightsInWords(jobRights(job,held.department_head===true),lang);
 return <details><summary>{fr?"Ce que ce poste permet : ":"What this job allows: "}<b>{jobName(held,lang)}</b>{held.department_head?(fr?" (responsable du service)":" (head of department)"):""}</summary>
  {rights.length?<ul>{rights.map(r=><li key={r.area}><b>{r.area}</b>: {r.level}</li>)}</ul>:<p className="fnote">{fr?"Les droits de ce poste n’ont pas pu être lus.":"The rights of this job could not be read."}</p>}</details>;
}

export function StaffRequestDecision({requests,lang,onDone}:{requests:readonly Request[];lang:Lang;onDone:()=>void}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [mode,setMode]=useState<"approve"|"refuse"|null>(null),[checked,setChecked]=useState(false),[note,setNote]=useState(""),[error,setError]=useState("");
 const [done,setDone]=useState<number|null>(null),[out,setOut]=useState<{approve:boolean;list:Outcome[]}|null>(null);
 const err=useId(),n=requests.length,busy=done!==null;
 const open=(m:"approve"|"refuse"|null)=>{setMode(m);setChecked(false);setNote("");setError("");setOut(null);};
 const send=async()=>{
  const approve=mode==="approve";
  if(approve&&!checked){setError(t("Tick the box first.","Cochez d’abord la case."));return;}
  if(!approve&&note.trim().length<5){setError(refusalText(lang,"reason_required"));return;}
  setError("");setDone(0);
  try{const list=await decideRequests(requests,approve,note.trim(),setDone);setOut({approve,list});setMode(null);}
  finally{setDone(null);}
  onDone();
 };
 const bad=out?.list.filter(x=>!x.ok)??[],good=out?.list.filter(x=>x.ok)??[],later=good.filter(x=>x.link==="later"||x.link==="failed");
 return <div>
  {n>0&&!mode&&<div className="cx-row">
   <button type="button" className="button-primary b" onClick={()=>open("approve")}><Check aria-hidden="true"/><span>{n>1?t(`Approve ${n}`,`Approuver ${n}`):t("Approve","Approuver")}</span></button>
   <button type="button" className="button-secondary b" onClick={()=>open("refuse")}><X aria-hidden="true"/><span>{n>1?t(`Refuse ${n}`,`Refuser ${n}`):t("Refuse","Refuser")}</span></button></div>}
  {n>0&&mode&&<form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();void send();}} aria-label={mode==="approve"?t("Approve","Approuver"):t("Refuse","Refuser")}>
   <p><b>{requests.map(r=>r.account.given_name+" "+r.account.family_name+(r.change?" ("+changeText(lang,r.change,[])+")":r.job?" ("+jobName(r.job,lang)+")":"")).join(", ")}</b></p>
   {mode==="approve"?<label className="chk"><input type="checkbox" checked={checked} disabled={busy} aria-describedby={err} onChange={e=>setChecked(e.target.checked)}/> {n>1?t("I have checked these people, their departments and their jobs","J’ai vérifié ces personnes, leurs services et leurs postes"):t("I have checked the person, the department and the job","J’ai vérifié la personne, le service et le poste")}</label>
    :<label><span>{t("Reason, sent to the administrator who asked","Motif, envoyé à l’administrateur qui a demandé")} *</span><textarea rows={3} maxLength={300} value={note} disabled={busy} aria-required="true" aria-describedby={err} onChange={e=>setNote(e.target.value)}/></label>}
   <p id={err} role="alert">{error}</p>
   <div className="cx-row"><button type="submit" className="button-primary b" disabled={busy}><Check aria-hidden="true"/><span>{busy?t(`Sending ${done} of ${n}…`,`Envoi ${done} sur ${n}…`):mode==="approve"?t("Confirm approval","Confirmer l’approbation"):t("Confirm refusal","Confirmer le refus")}</span></button>
    <button type="button" className="button-secondary b" disabled={busy} onClick={()=>open(null)}><X aria-hidden="true"/><span>{t("Cancel","Annuler")}</span></button></div>
  </form>}
  <div aria-live="polite">
   {good.length>0&&<p className="fnote"><CircleCheck aria-hidden="true" className="icon-md"/> <b>{out?.approve?t("Approved: ","Approuvé : "):t("Refused: ","Refusé : ")}</b>{good.map(x=>x.name).join(", ")}. {t("The administrator who asked is told.","L’administrateur qui a demandé est prévenu.")}</p>}
   {out?.approve&&later.length>0&&<p className="fnote"><b>{t("Next step: ","Étape suivante : ")}</b>{t("the staff file is linked within a few minutes by itself. If it is not, someone in Human Resources accepts the link (Waiting for me, Sign-in account links): ","le dossier est lié de lui-même en quelques minutes. Sinon, une personne des ressources humaines accepte le lien (En attente pour moi, Comptes de connexion) : ")}{later.map(x=>x.name).join(", ")}.</p>}
   {bad.length>0&&<div role="alert"><p><TriangleAlert aria-hidden="true" className="icon-md"/> <b>{t("Not done:","Non effectué :")}</b></p><ul>{bad.map(x=><li key={x.key}><b>{x.name}</b>: {refusalText(lang,x.code)}</li>)}</ul></div>}
  </div>
 </div>;
}
