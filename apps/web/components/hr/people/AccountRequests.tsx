"use client";
/**
 * Staff account requests in the HR frame (owner order, 22 December 2026): the administrator prepares an account or another job, Human Resources
 * approve or refuse with a reason. The list, one request, and the card on "My work" and "Waiting for me". The identity service answers only
 * someone who may read these requests, and decides again at every step; for everyone else the card is not there.
 */
import {ArrowLeft,RefreshCw} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {accountState,alone,blockOf,canDecide,changeRequests,changeText,jobName,jobState,openedAlone,readAccount,readAccounts,readChanges,readJobs,refusalText,requestsWaiting,waitingChanges,type AccountChange,type AccountList,type Request,type StaffAccount,type StaffJob} from "../../../lib/identity-and-access/staff-accounts";
import {decisionWords} from "../../../lib/identity-and-access/admin-it/who-decides";
import {facilityToday} from "../../../lib/facility-profile";
import {departmentName} from "../../../lib/service-names";
import {personOf,staffFileOf} from "../../../lib/identity-and-access/staff-hr";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {JobRights,StaffRequestDecision} from "../../identity-and-access/StaffRequestDecision";
import {DwCard,DwEmpty,DwHead,DwKv,DwNote,DwPill,DwTable,DwWho} from "../dw/Dw";
import {Btn,Crumb,PrintTable} from "./blocks";
import {Entries} from "./entries";
import {usePeople} from "./Frame";
import {icon} from "./icons";
import {fmtDate,useOrg} from "./lists";

type Read={phase:"loading"|"ready"|"forbidden"|"failed";list:AccountList|null};
/** Changes of open accounts (opened again, another job). Null when they were not read: an older service answers without them, the other requests stay. */
const changesNow=async():Promise<AccountChange[]|null>=>{const r=await readChanges();return r.ok?r.data.accountChanges??[]:null;};
function useRequests(){
 const [st,setSt]=useState<Read>({phase:"loading",list:null}),[changes,setChanges]=useState<AccountChange[]>([]);
 const load=useCallback(async()=>{const [r,c]=await Promise.all([readAccounts(),changesNow()]);
  if(c)setChanges(c);
  setSt(old=>r.ok?{phase:"ready",list:r.data}:r.status===401||r.status===403?{phase:"forbidden",list:null}:old.list?old:{phase:"failed",list:null});},[]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,true);
 const accounts=st.list?.accounts??[],waiting=[...requestsWaiting(accounts),...changeRequests(accounts,changes)].sort((a,b)=>a.at.localeCompare(b.at));
 // An account opened before this list has no name here, so it is counted and never decided unseen.
 const unnamed=st.list?waitingChanges(changes).filter(c=>!accounts.some(a=>a.account_id===c.account_id)).length:0;
 return {...st,load,waiting,unnamed};
}
/** Why this person may not decide a request. */
const blockText=(r:Request,lang:"en"|"fr")=>{
 const who=r.change&&decisionWords(r.change.can_be_decided_by_you,r.change.decision_block);
 return who?(lang==="fr"?"Décidé par : "+who[1]+".":"Decided by: "+who[0]+"."):refusalText(lang,blockOf(r)??"authority_denied");
};
/** The rights of the jobs; without them the request still opens and says so. */
function useJobs(){const [jobs,setJobs]=useState<StaffJob[]>([]);useEffect(()=>{void readJobs().then(r=>{if(r.ok)setJobs(r.data.jobs);});},[]);return jobs;}
const jobsOf=(r:Request)=>r.change?[]:r.job?[r.job]:r.account.jobs.filter(j=>j.status==="PENDING");

export function AccountRequestsCard(){
 const {t,lang}=usePeople(),st=useRequests(),jobs=useJobs();
 const mine=st.waiting.filter(canDecide);
 if(st.phase==="failed")return <DwCard title={t("Staff account requests","Demandes de compte")}><p className="fnote" role="status">{t("The account service did not answer, so requests are not counted here.","Le service des comptes n’a pas répondu : les demandes ne sont pas comptées ici.")}</p></DwCard>;
 if(!mine.length)return null;
 return <DwCard title={t(`Staff account requests (${mine.length})`,`Demandes de compte (${mine.length})`)}>
  <DwTable cols={[t("Person","Personne"),t("Jobs","Postes"),t("Prepared by","Préparé par"),""]} keys={mine.slice(0,8).map(r=>r.key)} label={t("Staff account requests","Demandes de compte")}
   rows={mine.slice(0,8).map(r=>[<DwWho key="w" name={personOf(r.account)} sub={r.account.staff_id}/>,<span key="j">{r.change?changeText(lang,r.change,jobs):jobsOf(r).map(j=>jobName(j,lang)).join(", ")}</span>,<span key="p">{(r.job?r.job.requested_by_name:r.account.created_by_name)??"—"}<small>{fmtDate(r.at,lang)}</small></span>,
    <Btn key="b" label={t("Review","Examiner")} icon={icon("Eye")} href={HR_PATH.account(r.account.account_id)}/>])}/>
  <Btn label={t("Open all requests","Ouvrir toutes les demandes")} icon={icon("Inbox")} href={HR_PATH.accounts}/>
 </DwCard>;
}

export function AccountRequests(){
 const {t,lang}=usePeople(),st=useRequests(),org=useOrg(),jobs=useJobs();
 const [picked,setPicked]=useState<ReadonlySet<string>>(new Set());
 const waiting=st.waiting,mine=waiting.filter(canDecide),group=mine.filter(r=>!openedAlone(r,jobs)),chosen=group.filter(r=>picked.has(r.key));
 const decided=(st.list?.accounts??[]).filter(a=>a.decided_at).sort((a,b)=>(b.decided_at??"").localeCompare(a.decided_at??"")).slice(0,20);
 const dept=(id?:string|null)=>departmentName(org?.departments.find(d=>d.id===id)?.name,lang)??"—";
 const set=(keys:string[],on:boolean)=>setPicked(old=>{const x=new Set(old);for(const k of keys)if(on)x.add(k);else x.delete(k);return x;});
 const cols=[t("Select","Sélectionner"),t("Person","Personne"),t("Department","Service"),t("Jobs and their rights","Postes et droits"),t("Prepared by","Préparé par"),""];
 return <>
  <DwHead title={t("Staff account requests","Demandes de compte")} sub={t("An administrator prepared these accounts and jobs. You approve or refuse them.","Un administrateur a préparé ces comptes et postes. Vous les approuvez ou les refusez.")} icon={icon("UserCheck")}
   acts={<>{st.list&&<PrintTable name={t("Staff account requests","Demandes de compte")} no={fmtDate(facilityToday(),lang)} tables={[
     {title:t("Waiting","En attente"),cols:[t("Staff ID","Matricule"),t("Person","Personne"),t("Department","Service"),t("Jobs","Postes"),t("Prepared by","Préparé par"),t("Date","Date")],
      rows:waiting.map(r=>{const js=jobsOf(r);return [r.account.staff_id,personOf(r.account),[...new Set(js.map(j=>dept(j.department_id)))].join(", ")||"—",r.change?changeText(lang,r.change,jobs):js.map(j=>jobName(j,lang)).join(", "),(r.job?r.job.requested_by_name:r.account.created_by_name)??"—",fmtDate(r.at,lang)];})},
     {title:t("Latest decisions","Dernières décisions"),cols:[t("Staff ID","Matricule"),t("Person","Personne"),t("Decided by","Décidé par"),t("Date","Date"),t("State","État")],rows:decided.map(a=>[a.staff_id,personOf(a),a.decided_by_name??"—",fmtDate(a.decided_at!,lang),accountState(lang,a.state).text])}]}
     note={st.unnamed>0?t(`Changes of accounts opened earlier that also wait: ${st.unnamed}.`,`Changements de comptes ouverts auparavant, aussi en attente : ${st.unnamed}.`):undefined}/>}<Btn label={t("Refresh","Actualiser")} icon={RefreshCw} onClick={()=>void st.load()}/></>}/>
  {st.phase==="loading"&&<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>}
  {st.phase==="forbidden"&&<DwNote tone="warn">{t("Your job may not read staff account requests.","Votre poste ne permet pas de lire les demandes de compte.")}</DwNote>}
  {st.phase==="failed"&&<DwNote tone="urg">{t("The account service did not answer. Press Refresh.","Le service des comptes n’a pas répondu. Appuyez sur Actualiser.")}</DwNote>}
  {st.list&&<>
   {st.list.approver==="SECOND_ADMINISTRATOR"&&<DwNote>{t("New requests are approved by a second administrator in this hospital (a setting). Requests made before that change stay here.","Dans cet hôpital, un second administrateur approuve les nouvelles demandes (paramètre). Celles faites avant ce changement restent ici.")}</DwNote>}
   <DwCard title={t(`Waiting (${waiting.length})`,`En attente (${waiting.length})`)}>
    {group.length>1&&<div className="cx-form"><label className="chk"><input type="checkbox" checked={group.every(r=>picked.has(r.key))} onChange={e=>set(group.map(r=>r.key),e.target.checked)}/> {t(`Select ${group.length} requests that can be decided together`,`Sélectionner ${group.length} demandes qui peuvent être décidées ensemble`)}</label></div>}
    {mine.length>group.length&&<p className="fnote">{t(`${mine.length-group.length} to open one by one: these jobs may prescribe or manage accounts, or their rights could not be read.`,`${mine.length-group.length} à ouvrir une par une : ces postes peuvent prescrire ou gérer les comptes, ou leurs droits n’ont pas pu être lus.`)}</p>}
    <StaffRequestDecision requests={chosen} lang={lang} onDone={()=>{setPicked(new Set());void st.load();}}/>
    {waiting.length?<DwTable cols={cols} keys={waiting.map(r=>r.key)} label={t("Waiting requests","Demandes en attente")} rows={waiting.map(r=>{const js=jobsOf(r),name=personOf(r.account);return [
      canDecide(r)?openedAlone(r,jobs)?<small key="c">{alone(lang)}</small>:<input key="c" type="checkbox" aria-label={t("Select ","Sélectionner ")+name} checked={picked.has(r.key)} onChange={e=>set([r.key],e.target.checked)}/>:<small key="c">{blockText(r,lang)}</small>,
      <DwWho key="w" name={name} sub={r.account.staff_id+(r.job?" · "+t("another job","un autre poste"):"")}/>,<span key="d">{[...new Set(js.map(j=>dept(j.department_id)))].join(", ")}</span>,
      <span key="j">{r.change&&changeText(lang,r.change,jobs)}{js.map(j=><JobRights key={j.assignment_id} job={jobs.find(x=>x.code===j.code)} held={j} lang={lang}/>)}</span>,<span key="p">{(r.job?r.job.requested_by_name:r.account.created_by_name)??"—"}<small>{fmtDate(r.at,lang)}</small></span>,
      <Btn key="b" label={t("Open","Ouvrir")} icon={icon("Eye")} href={HR_PATH.account(r.account.account_id)}/>];})}/>
     :<DwEmpty>{t("No request is waiting.","Aucune demande en attente.")}</DwEmpty>}
    {st.unnamed>0&&<p className="fnote">{t(`Changes of accounts opened earlier that also wait: ${st.unnamed}. An administrator sees them in Staff accounts.`,`Changements de comptes ouverts auparavant, aussi en attente : ${st.unnamed}. Un administrateur les voit dans Comptes du personnel.`)}</p>}
   </DwCard>
   {decided.length>0&&<DwCard title={t("Latest decisions","Dernières décisions")}><DwTable cols={[t("Person","Personne"),t("Decided by","Décidé par"),t("State","État"),""]} keys={decided.map(a=>a.account_id)}
    rows={decided.map(a=>{const s=accountState(lang,a.state);return [<DwWho key="w" name={personOf(a)} sub={a.staff_id}/>,<span key="d">{a.decided_by_name??"—"}<small>{fmtDate(a.decided_at!,lang)}</small></span>,<DwPill key="s" tone={s.tone}>{s.text}</DwPill>,<Btn key="b" label={t("Open","Ouvrir")} icon={icon("Eye")} href={HR_PATH.account(a.account_id)}/>];})}/></DwCard>}
  </>}
 </>;
}

export function AccountRequest({id}:{id:string}){
 const {t,lang}=usePeople(),org=useOrg(),jobs=useJobs();
 const [st,setSt]=useState<{phase:Read["phase"]|"gone";a:StaffAccount|null}>({phase:"loading",a:null}),[file,setFile]=useState<string|null|undefined>(undefined);
 const [changes,setChanges]=useState<AccountChange[]>([]);
 const load=useCallback(async()=>{const [r,c]=await Promise.all([readAccount(id),changesNow()]);if(c)setChanges(c);setSt(r.ok?{phase:"ready",a:r.data.account}:{phase:r.status===401||r.status===403?"forbidden":r.status===404?"gone":"failed",a:null});},[id]);
 useEffect(()=>{void load();},[load]);
 const a=st.a,sid=a?.staff_id;
 useEffect(()=>{if(sid)void staffFileOf(sid).then(r=>setFile(r.ok&&r.data?r.data.id:null));},[sid]);
 const back=<Crumb><a className="lnk" href={HR_PATH.accounts}>{t("Staff account requests","Demandes de compte")}</a>{a&&" / "+personOf(a)}</Crumb>;
 if(!a)return <>{back}<DwHead title={t("Staff account request","Demande de compte")} icon={icon("UserCheck")} acts={<Btn label={t("Back","Retour")} icon={ArrowLeft} href={HR_PATH.accounts}/>}/>
  <DwNote tone={st.phase==="loading"?undefined:"warn"}>{st.phase==="loading"?t("Loading…","Chargement…"):st.phase==="forbidden"?t("Your job may not read staff account requests.","Votre poste ne permet pas de lire les demandes de compte."):st.phase==="gone"?refusalText(lang,"not_found"):t("The account service did not answer. Reload the page.","Le service des comptes n’a pas répondu. Rechargez la page.")}</DwNote></>;
 const requests=[...requestsWaiting([a]),...changeRequests([a],changes)],mine=requests.filter(canDecide),others=requests.filter(r=>!canDecide(r)),s=accountState(lang,a.state);
 const dept=(x?:string|null)=>departmentName(org?.departments.find(d=>d.id===x)?.name,lang)??"—";
 return <>{back}
  <DwHead title={personOf(a)} sub={a.staff_id} icon={icon("UserCheck")} acts={<><DwPill tone={s.tone}>{s.text}</DwPill>{file&&<Btn label={t("Open the staff file","Ouvrir le dossier")} icon={icon("Folder")} href={HR_PATH.file(file)}/>}</>}/>
  {/* Read before deciding: what whoever prepared the request wrote on the person's staff file. */}
  {requests.length>0&&<DwCard title={t("What to confirm","À confirmer")}>{file?<Entries kinds={["note"]} staffId={file} on={file} labels={{note:t("Note on the staff file","Note du dossier")}}/>
   :<p className="fnote">{file===null?t("No staff file could be read for this staff ID. Check the person, the department and the job yourself.","Aucun dossier n’a pu être lu pour ce matricule. Vérifiez vous-même la personne, le service et le poste."):t("Loading…","Chargement…")}</p>}
   {mine.some(r=>openedAlone(r,jobs))&&<DwNote tone="warn">{t("This job may prescribe or manage accounts, or its rights could not be read. Check the person’s licence and contract before you approve.","Ce poste peut prescrire ou gérer les comptes, ou ses droits n’ont pas pu être lus. Vérifiez l’autorisation d’exercer et le contrat avant d’approuver.")}</DwNote>}</DwCard>}
  <DwCard title={t("Your decision","Votre décision")}>
   {requests.map(r=>r.change&&<p key={r.key}><b>{changeText(lang,r.change,jobs)}</b>{r.change.reason&&". "+t("Reason: ","Motif : ")+r.change.reason}</p>)}
   <StaffRequestDecision requests={mine} lang={lang} onDone={()=>void load()}/>
   {!mine.length&&<p>{others[0]?blockText(others[0],lang):t("Nothing waits for a decision.","Rien n’attend une décision.")}</p>}
   {a.decision_note&&<p><b>{t("Reason given: ","Motif donné : ")}</b>{a.decision_note}</p>}</DwCard>
  <DwCard title={t("Request","Demande")}><DwKv rows={[[t("Person","Personne"),personOf(a)],[t("Staff ID","Matricule"),a.staff_id],[t("Prepared by","Préparé par"),a.created_by_name??"—"],[t("Date","Date"),a.created_at?fmtDate(a.created_at,lang):"—"],
   ...(a.decided_at?[[t("Decided by","Décidé par"),(a.decided_by_name??"—")+" · "+fmtDate(a.decided_at,lang)] as [string,string]]:[])]}/></DwCard>
  <DwCard title={t("Jobs","Postes")}><DwTable cols={[t("Job and its rights","Poste et droits"),t("Department","Service"),t("From","Du"),t("Until","Au"),t("State","État")]} keys={a.jobs.map(j=>j.assignment_id)}
   rows={a.jobs.map(j=>{const x=jobState(lang,j.status);return [<JobRights key="r" job={jobs.find(y=>y.code===j.code)} held={j} lang={lang}/>,<span key="d">{dept(j.department_id)}</span>,<span key="f">{j.starts_at?fmtDate(j.starts_at,lang):"—"}</span>,<span key="u">{j.ends_at?fmtDate(j.ends_at,lang):t("No end","Sans fin")}</span>,<DwPill key="s" tone={x.tone}>{x.text}</DwPill>];})}/></DwCard>
  <p className="fnote">{t("After your approval the administrator hands over the one-time password. You never see it.","Après votre approbation, l’administrateur remet le mot de passe à usage unique. Vous ne le voyez jamais.")}</p>
 </>;
}
