"use client";
/**
 * The decision on staff account requests, the same for Human Resources and for a second administrator (the hospital's setting decides which of
 * them the server accepts). One request or several: each is sent as its own command and every refusal is told by person. Also the rights of a
 * job in plain words. The server checks the person, the kind of approver and that nobody decides their own request.
 */
import {useEffect,useId,useRef,useState} from "react";
import {Check,CircleCheck,TriangleAlert,X} from "lucide-react";
import {changeText,jobName,jobRights,noAnswer,noAnswerWords,refusalText,rightsInWords,type AccountJob,type Lang,type Request,type StaffJob} from "../../lib/identity-and-access/staff-accounts";
import {decideRequests,type Outcome} from "../../lib/identity-and-access/staff-hr";

export function JobRights({job,held,lang}:{job:StaffJob|undefined;held:Pick<AccountJob,"name_en"|"name_fr"|"department_head">;lang:Lang}){
 const fr=lang==="fr",rights=rightsInWords(jobRights(job,held.department_head===true),lang);
 return <details><summary>{fr?"Ce que ce poste permet : ":"What this job allows: "}<b>{jobName(held,lang)}</b>{held.department_head?(fr?" (responsable du service)":" (head of department)"):""}</summary>
  {rights.length?<ul>{rights.map(r=><li key={r.area}><b>{r.area}</b>: {r.level}</li>)}</ul>:<p className="fnote">{fr?"Les droits de ce poste n’ont pas pu être lus.":"The rights of this job could not be read."}</p>}</details>;
}

export function StaffRequestDecision({requests,lang,onDone}:{requests:readonly Request[];lang:Lang;onDone:()=>void}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [checked,setChecked]=useState(false),[note,setNote]=useState(""),[error,setError]=useState("");
 const [done,setDone]=useState<number|null>(null),[out,setOut]=useState<{approve:boolean;list:Outcome[]}|null>(null);
 const err=useId(),n=requests.length,busy=done!==null;
 const box=useRef<HTMLInputElement>(null),why=useRef<HTMLTextAreaElement>(null);
 // The tick says that THESE people were checked: another choice of requests takes it away again.
 const which=requests.map(r=>r.key).join("|");
 useEffect(()=>{setChecked(false);setError("");},[which]);
 /** The case, the tick, the reason and both answers stand together: one press decides, and what is missing is named and gets the cursor. */
 const send=async(approve:boolean)=>{
  if(busy)return;
  if(approve&&!checked){setError(t("Tick the box first.","Cochez d’abord la case."));box.current?.focus();return;}
  if(!approve&&note.trim().length<5){setError(refusalText(lang,"reason_required"));why.current?.focus();return;}
  setError("");setOut(null);setDone(0);
  try{const list=await decideRequests(requests,approve,approve?"":note.trim(),setDone);setOut({approve,list});setChecked(false);setNote("");}
  finally{setDone(null);}
  onDone();
 };
 const failed=out?.list.filter(x=>!x.ok)??[],bad=failed.filter(x=>!noAnswer(x.code)),unknown=failed.filter(x=>noAnswer(x.code)),good=out?.list.filter(x=>x.ok)??[],later=good.filter(x=>x.link==="later"||x.link==="failed");
 return <div>
  {n>0&&<div className="cx-form" role="group" aria-label={t("Your decision","Votre décision")}>
   <p><b>{requests.map(r=>r.account.given_name+" "+r.account.family_name+(r.change?" ("+changeText(lang,r.change,[])+")":r.job?" ("+jobName(r.job,lang)+")":"")).join(", ")}</b></p>
   <label className="chk"><input ref={box} type="checkbox" checked={checked} disabled={busy} aria-describedby={err} onChange={e=>{setChecked(e.target.checked);setError("");}}/> {n>1?t("I have checked these people, their departments and their jobs","J’ai vérifié ces personnes, leurs services et leurs postes"):t("I have checked the person, the department and the job","J’ai vérifié la personne, le service et le poste")}</label>
   <label><span>{t("Reason, if you refuse (sent to the administrator who asked)","Motif, en cas de refus (envoyé à l’administrateur qui a demandé)")}</span><textarea ref={why} rows={2} maxLength={300} value={note} disabled={busy} aria-describedby={err} onChange={e=>{setNote(e.target.value);setError("");}}/></label>
   <p id={err} role="alert">{error}</p>
   <div className="cx-row"><button type="button" className="button-primary b" disabled={busy} onClick={()=>void send(true)}><Check aria-hidden="true"/><span>{busy?t(`Sending ${done} of ${n}…`,`Envoi ${done} sur ${n}…`):n>1?t(`Approve ${n}`,`Approuver ${n}`):t("Approve","Approuver")}</span></button>
    <button type="button" className="button-secondary b" disabled={busy} onClick={()=>void send(false)}><X aria-hidden="true"/><span>{n>1?t(`Refuse ${n}`,`Refuser ${n}`):t("Refuse","Refuser")}</span></button></div>
  </div>}
  <div aria-live="polite">
   {good.length>0&&<p className="fnote"><CircleCheck aria-hidden="true" className="icon-md"/> <b>{out?.approve?t("Approved: ","Approuvé : "):t("Refused: ","Refusé : ")}</b>{good.map(x=>x.name).join(", ")}. {t("The administrator who asked is told.","L’administrateur qui a demandé est prévenu.")}</p>}
   {out?.approve&&later.length>0&&<p className="fnote"><b>{t("Next step: ","Étape suivante : ")}</b>{t("the staff file is linked within a few minutes by itself. If it is not, someone in Human Resources accepts the link (Waiting for me, Sign-in account links): ","le dossier est lié de lui-même en quelques minutes. Sinon, une personne des ressources humaines accepte le lien (En attente pour moi, Comptes de connexion) : ")}{later.map(x=>x.name).join(", ")}.</p>}
   {bad.length>0&&<div role="alert"><p><TriangleAlert aria-hidden="true" className="icon-md"/> <b>{t("Not done:","Non effectué :")}</b></p><ul>{bad.map(x=><li key={x.key}><b>{x.name}</b>: {refusalText(lang,x.code)}</li>)}</ul></div>}
   {unknown.length>0&&<div role="alert"><p><TriangleAlert aria-hidden="true" className="icon-md"/> <b>{noAnswerWords(lang)[0]}</b> {unknown.map(x=>x.name).join(", ")}. {noAnswerWords(lang)[1]}</p></div>}
  </div>
 </div>;
}
