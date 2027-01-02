"use client";
/**
 * The director's cards for departments: rosters waiting for approval, and who heads and assists each department (with what is missing).
 * The HR service decides who may approve or name somebody, and refuses anybody deciding about themselves or a roster they prepared.
 */
import {Check,Eye,Undo2,UserCheck,UserPlus,UserX,X} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {call,type Failure,type Result} from "../../../lib/hr/client";
import {facilityDayOf,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {DwCard,DwChips,DwEmpty,DwTable} from "../dw/Dw";
import {Btn,Pill} from "./blocks";
import {refusalWords} from "./DepartmentRoleFields";
import {usePeople} from "./Frame";
import {fmtDate} from "./lists";
import styles from "./people.module.css";
import {departmentName,jobTitle} from "../../../lib/service-names";

type Waiting={id:string;departmentName:string;periodStart:string;periodEnd:string;revision:number;submittedAt:string|null;submittedAs:string|null;submittedByName:string|null;shiftCount:number;vacancies:number;version:number};
type Shift={id:string;templateCode:string;startsAt:string;endsAt:string;familyName:string|null;staffNumber:string|null};
export type Posts={id:string;name:string;headStaffId:string|null;headName:string|null;pendingId:string|null;pendingHeadName:string|null;pendingVersion:number|null;pendingRequestedOnly:boolean|null;/** The service: this person can confirm or refuse the waiting change. */pendingCanDecide?:boolean;
 assistantStaffId:string|null;assistantName:string|null;assistantPendingId:string|null;assistantPendingAction:string|null;assistantPendingName:string|null;assistantPendingVersion:number|null;assistantPendingRequestedOnly:boolean|null;assistantPendingCanDecide?:boolean};
type Gap={id:string;noHead:boolean;noAssistant:boolean;noRosterNextWeek:boolean};
/** The service answers PROPOSED when a second person must still confirm: the message must say so. */
const waits=(data:unknown)=>!!data&&typeof data==="object"&&(data as {status?:unknown}).status==="PROPOSED";

function Refused({failure,retry}:{failure:Failure;retry:()=>void}){
 const {t,lang}=usePeople();
 return <p className={styles.err} role="alert">{refusalWords(lang,failure)} <button type="button" className="lnk" onClick={retry}>{t("Try again","Réessayer")}</button></p>;
}

/** Rosters sent by the heads. Nothing is drawn for a person who is not the approver chosen by the hospital. */
export function RostersWaitingCard(){
 const p=usePeople();const {t,lang}=p;
 useFacilityProfile();
 const [st,setSt]=useState<{data?:{items:Waiting[];canApprove:boolean};failure?:Failure}>({});
 const [error,setError]=useState("");
 const load=useCallback(()=>{const c=new AbortController();
  void call<{items:Waiting[];canApprove:boolean}>("GET","rosters/awaiting-approval",{signal:c.signal}).then(r=>{if(!c.signal.aborted)setSt(r.ok?{data:r.data}:{failure:r});});
  return()=>c.abort();},[]);
 useEffect(()=>load(),[load]);
 const title=t("Rosters waiting for approval","Plannings en attente d’approbation");
 if(st.failure?.kind==="forbidden"||st.data&&!st.data.canApprove)return null;
 const as=(k:string|null)=>k==="HEAD"?t("head","chef"):k==="ASSISTANT"?t("assistant head","adjoint"):k==="ACTING_HEAD"?t("standing in for the head","remplace le chef"):k==="HR"?t("HR","RH"):"";
 const week=(x:Waiting)=>`${fmtDate(x.periodStart,lang)} → ${fmtDate(x.periodEnd,lang)}`;
 const open=async(x:Waiting)=>{
  setError("");
  const r=await call<{shifts:Shift[]}>("GET",`rosters/${x.id}`);
  if(!r.ok){setError(refusalWords(lang,r));return;}
  p.openPreview({name:`${t("Roster","Planning")} · ${departmentName(x.departmentName,lang)}`,no:`${departmentName(x.departmentName,lang)} · ${week(x)}`,title:t("ROSTER (NOT YET APPROVED)","PLANNING (PAS ENCORE APPROUVÉ)"),body:
   <table><thead><tr><th>{t("Date","Date")}</th><th>{t("Shift","Vacation")}</th><th>{t("Hours","Horaires")}</th><th>{t("Employee","Employé")}</th></tr></thead>
    <tbody>{r.data.shifts.map(s=><tr key={s.id}><td>{fmtDate(facilityDayOf(s.startsAt)??"",lang)}</td><td>{s.templateCode}</td><td>{showTime(s.startsAt).split(" ").pop()} → {showTime(s.endsAt).split(" ").pop()}</td><td>{s.familyName?`${s.familyName} · ${s.staffNumber??""}`:t("Nobody yet","Personne encore")}</td></tr>)}</tbody></table>});
 };
 /** Approves a roster, or returns it with a reason to the head who sent it. */
 const decide=(x:Waiting,approve:boolean)=>p.openForm({title:approve?t("Approve the roster","Approuver le planning"):t("Return the roster","Renvoyer le planning"),ok:approve?t("Approve","Approuver"):t("Return","Renvoyer"),
  intro:`${departmentName(x.departmentName,lang)} · ${week(x)}. ${approve?t("The staff see it as soon as it is approved.","Le personnel le voit dès qu’il est approuvé."):t("The head reads your reason, corrects the roster and sends it again.","Le chef lit votre motif, corrige le planning et le renvoie.")}${approve&&x.vacancies?" "+t(`${x.vacancies} shift(s) have nobody yet.`,`${x.vacancies} vacation(s) sans personne.`):""}`,
  fields:approve?[]:[{k:"note",label:t("Reason","Motif"),type:"area",req:true}],
  run:(v,key)=>call("POST",`rosters/${x.id}/review`,{key,body:{expectedVersion:x.version,approve,note:approve?undefined:v.note?.trim()}}),onDone:load});
 return <DwCard title={title}>
  {error&&<p className={styles.err} role="alert">{error}</p>}
  {st.failure?<Refused failure={st.failure} retry={load}/>:!st.data?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:st.data.items.length?
   <DwTable label={title} cols={[t("Department","Service"),t("Period","Période"),t("Sent by","Envoyé par"),t("Shifts","Vacations"),""]} keys={st.data.items.map(x=>x.id)}
    rows={st.data.items.map(x=>[<b key="d">{departmentName(x.departmentName,lang)}</b>,<span key="w">{week(x)}{x.revision>1&&<small>{t("Revision","Révision")} {x.revision}</small>}</span>,
     <span key="s">{x.submittedByName??t("Name not shown","Nom non affiché")}<small>{[as(x.submittedAs),x.submittedAt?showTime(x.submittedAt):""].filter(Boolean).join(" · ")}</small></span>,
     <span key="n">{x.shiftCount} {x.vacancies>0&&<Pill tone="w">{x.vacancies} {t("with nobody","sans personne")}</Pill>}</span>,
     <span key="a" className="cx-row"><Btn label={t("Open","Ouvrir")} icon={Eye} onClick={()=>void open(x)}/><Btn kind="p" label={t("Approve","Approuver")} icon={Check} onClick={()=>decide(x,true)}/><Btn label={t("Return","Renvoyer")} icon={Undo2} onClick={()=>decide(x,false)}/></span>])}/>
   :<DwEmpty>{t("No roster is waiting for you.","Aucun planning ne vous attend.")}</DwEmpty>}
 </DwCard>;
}

type Show="all"|"head"|"assistant"|"roster"|"waiting";
/** Every department with its head, its assistant and next week's roster. */
export function DepartmentPostsCard({onChanged}:{onChanged?:()=>void}){
 const p=usePeople();const {t,lang}=p;const mayPrint=useMayRead("hrStaff");
 const [st,setSt]=useState<{rows?:Posts[];gaps?:Map<string,Gap>;gapsFailed?:boolean;failure?:Failure}>({});
 const [show,setShow]=useState<Show>("all");const [error,setError]=useState("");
 const load=useCallback(()=>{const c=new AbortController();
  void Promise.all([call<{items:Posts[]}>("GET","departments/heads",{signal:c.signal}),call<{items:Gap[]}>("GET","departments/gaps",{signal:c.signal})]).then(([h,g])=>{if(c.signal.aborted)return;
   // The heads are shown also when the check of next week’s rosters did not answer: that column then says so.
   setSt(h.ok?{rows:h.data.items,gaps:new Map(g.ok?g.data.items.map(x=>[x.id,x]):[]),gapsFailed:!g.ok}:{failure:h});});
  return()=>c.abort();},[]);
 useEffect(()=>load(),[load]);
 const done=()=>{load();onChanged?.();};
 const title=t("Heads, assistants and rosters","Chefs, adjoints et plannings");
 /** The new holder is chosen among the active staff of that department: the service accepts nobody else. */
 const name=async(d:Posts,post:"head"|"assistant")=>{
  setError("");
  const r:Result<{items:{id:string;givenName:string;familyName:string;jobTitle:string|null;status:string;role:string}[]}>=await call("GET",`departments/${d.id}/staff`);
  if(!r.ok){setError(refusalWords(lang,r));return;}
  const people=r.data.items.filter(x=>x.status==="ACTIVE"&&x.role==="MEMBER");
  if(!people.length){setError(t("No other active member of staff in this department: ","Aucun autre agent actif dans ce service : ")+departmentName(d.name,lang));return;}
  const holder=post==="head"?d.headName:d.assistantName,held=post==="head"?d.headStaffId:d.assistantStaffId;
  const word=post==="head"?t("Name the head of department","Nommer le chef de service"):t("Name the assistant head","Nommer l’adjoint au chef de service");
  p.openForm({title:word,ok:held?t("Replace","Remplacer"):t("Save","Enregistrer"),
   intro:departmentName(d.name,lang)+". "+(held?t("This replaces: ","Ceci remplace : ")+(holder??t("name not shown","nom non affiché"))+". ":"")+t("The post gives rights only inside this department and changes no sign-in access.","La fonction ne donne des droits que dans ce service et ne change aucun accès."),
   fields:[{k:"who",label:t("Person","Personne"),type:"select",req:true,opts:people.map(x=>[x.id,`${x.givenName} ${x.familyName}${x.jobTitle?" · "+jobTitle(x.jobTitle,lang):""}`] as [string,string])},{k:"why",label:t("Reason (optional)","Motif (facultatif)"),type:"area"}],
   run:(v,key)=>call("POST",`departments/${d.id}/${post}`,{key,body:{[post==="head"?"headStaffId":"assistantStaffId"]:v.who,reason:v.why?.trim()||undefined}}),
   said:x=>waits(x)?t("Asked for. A second person must confirm it before it takes effect.","Demandé. Une seconde personne doit confirmer avant l’effet."):t("Saved. It is in force now.","Enregistré. En vigueur maintenant."),onDone:done});
 };
 const end=(d:Posts)=>p.openForm({title:t("End the assistant’s post","Mettre fin à la fonction d’adjoint"),ok:t("End the post","Mettre fin"),intro:`${departmentName(d.name,lang)} · ${d.assistantName??""}`,fields:[{k:"why",label:t("Reason","Motif"),type:"area",req:true}],
  run:(v,key)=>call("POST",`departments/${d.id}/assistant/end`,{key,body:{reason:v.why?.trim()}}),
  said:x=>waits(x)?t("Asked for. A second person must confirm it before it takes effect.","Demandé. Une seconde personne doit confirmer avant l’effet."):t("The post is ended.","La fonction a pris fin."),onDone:done});
 const decide=(d:Posts,post:"head"|"assistant",approve:boolean)=>{const id=post==="head"?d.pendingId:d.assistantPendingId,version=post==="head"?d.pendingVersion:d.assistantPendingVersion;
  p.openForm({title:approve?t("Approve the choice","Approuver le choix"):t("Refuse the choice","Refuser le choix"),ok:approve?t("Approve","Approuver"):t("Refuse","Refuser"),intro:`${departmentName(d.name,lang)} · ${pending(d,post)}`,
   fields:approve?[]:[{k:"note",label:t("Reason","Motif"),type:"area",req:true}],run:(v,key)=>call("POST",`department-${post}-changes/${id}/decision`,{key,body:{expectedVersion:version,approve,note:approve?undefined:v.note?.trim()}}),onDone:done});};
 const pending=(d:Posts,post:"head"|"assistant")=>post==="head"?t("Head asked for: ","Chef demandé : ")+(d.pendingHeadName??"—"):d.assistantPendingAction==="END"?t("End of post asked for","Fin de fonction demandée"):t("Assistant asked for: ","Adjoint demandé : ")+(d.assistantPendingName??"—");
 const rows=st.rows??[],gap=(d:Posts)=>st.gaps?.get(d.id);
 const is:Record<Show,(d:Posts)=>boolean>={all:()=>true,head:d=>st.gapsFailed?!d.headStaffId:!!gap(d)?.noHead,assistant:d=>st.gapsFailed?!d.assistantStaffId:!!gap(d)?.noAssistant,roster:d=>!!gap(d)?.noRosterNextWeek,waiting:d=>!!d.pendingId||!!d.assistantPendingId};
 const words:[Show,string][]=[["all",t("All","Tous")],["head",t("No head","Sans chef")],["assistant",t("No assistant","Sans adjoint")],["roster",t("No roster next week","Sans planning la semaine prochaine")],["waiting",t("Choice waiting","Choix en attente")]];
 const cell=(d:Posts,post:"head"|"assistant")=>{const id=post==="head"?d.headStaffId:d.assistantStaffId,holder=post==="head"?d.headName:d.assistantName,wait=post==="head"?d.pendingId:d.assistantPendingId,can=post==="head"?d.pendingCanDecide:d.assistantPendingCanDecide;
  return <span key={post}>{id?holder??t("Name not shown","Nom non affiché"):<Pill tone="w">{t("Nobody","Personne")}</Pill>}
   {wait&&<><small>{pending(d,post)}</small>{can?<span className="cx-row"><Btn kind="p" label={t("Approve","Approuver")} icon={Check} onClick={()=>decide(d,post,true)}/><Btn label={t("Refuse","Refuser")} icon={X} onClick={()=>decide(d,post,false)}/></span>:<small>{t("A second person confirms it.","Une seconde personne le confirme.")}</small>}</>}</span>;};
 const list=rows.filter(is[show]);
 return <DwCard title={title} extra={mayPrint&&rows.length>0&&<PrintListLink list="department-heads" className="button-secondary b"/>}>
  {error&&<p className={styles.err} role="alert">{error}</p>}
  {st.failure?<Refused failure={st.failure} retry={load}/>:!st.rows?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:<>
   {st.gapsFailed&&<p className="fnote" role="alert">{t("Next week’s rosters could not be read.","Les plannings de la semaine prochaine n’ont pas pu être lus.")} <button type="button" className="lnk" onClick={load}>{t("Try again","Réessayer")}</button></p>}
   <DwChips label={title} value={show} onChange={k=>setShow(k as Show)} chips={words.filter(([k])=>k!=="roster"||!st.gapsFailed).map(([key,label])=>({key,label,count:rows.filter(is[key]).length}))}/>
   {list.length?<DwTable label={title} cols={[t("Department","Service"),t("Head","Chef"),t("Assistant head","Adjoint"),t("Next week’s roster","Planning de la semaine prochaine"),""]} keys={list.map(d=>d.id)}
    rows={list.map(d=>[<b key="d">{departmentName(d.name,lang)}</b>,cell(d,"head"),cell(d,"assistant"),st.gapsFailed?<span key="r">{t("Not read","Non lu")}</span>:gap(d)?.noRosterNextWeek?<Pill key="r" tone="w">{t("Not approved yet","Pas encore approuvé")}</Pill>:<Pill key="r" tone="g">{t("Approved","Approuvé")}</Pill>,
     <span key="a" className="cx-row">{!d.pendingId&&<Btn label={d.headStaffId?t("Change head","Changer le chef"):t("Name a head","Nommer un chef")} icon={UserCheck} onClick={()=>void name(d,"head")}/>}
      {!d.assistantPendingId&&<Btn label={d.assistantStaffId?t("Change assistant","Changer l’adjoint"):t("Name an assistant","Nommer un adjoint")} icon={UserPlus} onClick={()=>void name(d,"assistant")}/>}
      {d.assistantStaffId&&!d.assistantPendingId&&<Btn label={t("End assistant","Fin d’adjoint")} icon={UserX} onClick={()=>end(d)}/>}</span>])}/>
    :<DwEmpty>{t("Nothing here.","Rien ici.")}</DwEmpty>}</>}
 </DwCard>;
}
