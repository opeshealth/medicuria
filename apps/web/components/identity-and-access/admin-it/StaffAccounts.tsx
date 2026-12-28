"use client";
/**
 * Drawing 15 "Staff accounts", connected to the identity service: every account prepared on screen with its state, its record (jobs, one-time
 * password, link with the HR file, clinical steps still needed) and, below, the accounts opened earlier, which keep their own record page.
 * Suspending, reopening, closing and the recovery code stay the drawn register's steps, shown under the account.
 */
import {useSavedNotice} from "../../ui/SavedNotice";
import {useRouter} from "next/navigation";
import {useCallback,useEffect,useMemo,useState,type ReactNode} from "react";
import {Dw15} from "../../drawn/Dw15";
import {DateInput} from "../../ui/DateInput";
import {printRegister} from "../../print/print-register";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {facilityInstant,showDate,showTime} from "../../../lib/facility-profile";
import {pageOf} from "../../../lib/list-output";
import {preparesAccounts,csvText,LIST_PAGE,type RoleKey} from "../../../lib/identity-and-access/admin-it/model";
import {documentName,notRecorded,type OnboardingIdentity,CLINICAL_STEPS,accountState,changeText,addJob,approverName,blockOf,canDecide,endedPasswords,endingPasswords,endJob,issuePassword,jobName,jobState,oneByOne,passwordState,readAccount,refusalText,replacePassword,canResetPin,requestsWaiting,resetPin,unlockAccount,
 alone,mayPrepare,openedAlone,waitsForPassword,type AccountJob,type Lang,type StaffAccount,type StaffJob} from "../../../lib/identity-and-access/staff-accounts";
import {onboardingIdentity,askHrLink,personOf,staffFileOf} from "../../../lib/identity-and-access/staff-hr";
import {loadAccountLink,loadOrg,type Org} from "../../../lib/hr/people/source";
import {departmentName} from "../../../lib/service-names";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {JobRights,StaffRequestDecision} from "../StaffRequestDecision";
import {pageHref} from "./nav";
import {OneTimeSlips,type Slip} from "./OneTimeSlips";
import {RegisterPage} from "./Register";
import {useAuthorities,useGrantSteps} from "./use-work";
import {StatePill,Warn,WhoApproves,phaseOf,useStaffAccounts,type Failed} from "./staff-parts";
import {Btn,Card,Dialog,Empty,Head,Ico,Kv,Pages,PhaseMessage,Pill,Toast} from "./ui";
import {useAdminData} from "./useAdminData";
import css from "./admin-it.module.css";

const day=(iso:string|null|undefined,l:Lang)=>iso?showDate(iso,l):"";
const jobsText=(a:StaffAccount,l:Lang)=>a.jobs.filter(j=>a.state==="refused"||!["REJECTED","ENDED","EXPIRED"].includes(j.status)).map(j=>jobName(j,l)).join(", ");
/** The tab of the people to whom the administrator still has to hand a password; every other tab is an account state. */
const TO_GIVE="_password";
/** The tab of the first passwords that ended before use or end within a day. */
const AGAIN="_again";
type Refused={name:string;code:string}[];
/** One password after the other; a refusal is told by person and never stops the rest. */
async function givePasswords(list:readonly StaffAccount[],progress?:(n:number)=>void):Promise<{slips:Slip[];refused:Refused}>{
 const slips:Slip[]=[],refused:Refused=[];
 for(const {item,result} of await oneByOne(list,a=>issuePassword(a.account_id),progress))
  if(result.ok)slips.push({account:item,password:result.data});else refused.push({name:personOf(item),code:result.code});
 return {slips,refused};
}

export function StaffAccountsPage({role,user,record,below}:{role:RoleKey;user?:string|null;record?:string|null;below?:ReactNode}){
 const st=useStaffAccounts();
 const [shell]=useShellLanguage();const lang:Lang=shell==="fr"?"fr":"en";
 const mine=record?st.list?.accounts.find(a=>a.account_id===record||a.user_ref===record):undefined;// a message names the person, the list the account
 const old=<RegisterPage page="accounts" role={role} user={user} record={record} below={below}/>;
 if(record){
  if(st.phase==="loading")return <Dw15 className={css.root}><PhaseMessage phase="loading" lang={lang}/></Dw15>;
  // An account opened before this page existed, or one beyond the list: the drawn register shows it.
  return mine&&st.list?<><Dw15 className={css.root}><AccountRecord first={mine} jobs={st.jobs} lang={lang} role={role} onChange={st.reload}/></Dw15>
   {mine.account_status!=="PENDING_VERIFICATION"&&mine.account_status!=="REJECTED"&&<RegisterPage page="accounts" role={role} user={user} record={record} under below={below}/>}</>:old;
 }
 return <><Dw15 className={css.root}><AccountList st={st} lang={lang} role={role}/></Dw15>{below}</>;
}

function AccountList({st,lang,role}:{st:ReturnType<typeof useStaffAccounts>;lang:Lang;role:RoleKey}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const router=useRouter(),earlier=useAdminData(["accounts"]);
 const [q,setQ]=useState(""),[tab,setTab]=useState(""),[sort,setSort]=useState(""),[shownPage,setPage]=useState(0),[picked,setPicked]=useState<ReadonlySet<string>>(new Set());
 const [busy,setBusy]=useState<number|null>(null),[given,setGiven]=useState<{slips:Slip[];refused:Refused}|null>(null);
 const all=useMemo(()=>st.list?.accounts??[],[st.list]);
 // Human Resources approve and do not prepare: the steps of whoever prepares are not offered to them, the service would refuse each one.
 const prepares=mayPrepare(useAuthorities());
 const states=[...new Set(all.map(a=>a.state))],toGive=prepares?all.filter(waitsForPassword):[],ended=prepares?endedPasswords(all):[],ending=prepares?endingPasswords(all):[],again=[...ended,...ending],
  active=tab===AGAIN?(again.length?tab:""):tab===TO_GIVE?(toGive.length?tab:""):states.includes(tab)?tab:"",term=q.trim().toLowerCase();
 useEffect(()=>{setPage(0);},[q,tab,sort]);
 const found=all.filter(a=>(!active||(active===AGAIN?again.includes(a):active===TO_GIVE?waitsForPassword(a):a.state===active))&&(!term||[personOf(a),a.staff_id,jobsText(a,lang)].join(" ").toLowerCase().includes(term)));
 const shown=sort==="name"?[...found].sort((a,b)=>personOf(a).localeCompare(personOf(b),lang)):found;
 // The screen shows one page; the search, the file and the paper take the whole list.
 const at=pageOf(shown,shownPage,LIST_PAGE);
 const requests=useMemo(()=>requestsWaiting(all),[all]);
 const decidable=requests.filter(r=>canDecide(r)&&!openedAlone(r,st.jobs)&&picked.has(r.account.account_id)),issue=all.filter(a=>picked.has(a.account_id)&&(toGive.includes(a)||ending.includes(a)));
 const useful=(a:StaffAccount)=>toGive.includes(a)||ending.includes(a)||requests.some(r=>r.account.account_id===a.account_id&&canDecide(r)&&!openedAlone(r,st.jobs));
 const single=(a:StaffAccount)=>requests.some(r=>r.account.account_id===a.account_id&&canDecide(r)&&openedAlone(r,st.jobs));
 const pickable=at.rows.filter(useful),allPicked=pickable.length>0&&pickable.every(a=>picked.has(a.account_id));
 const toggle=(ids:string[],on:boolean)=>setPicked(old=>{const x=new Set(old);for(const i of ids)if(on)x.add(i);else x.delete(i);return x;});
 const give=async()=>{setBusy(0);try{setGiven(await givePasswords(issue,setBusy));}finally{setBusy(null);}setPicked(new Set());void st.reload();};
 const cols=[t("Name","Nom"),t("Staff ID","Matricule"),t("Jobs","Postes"),t("Prepared by","Préparé par"),t("One-time password","Mot de passe à usage unique"),t("State","État")];
 const table=()=>({columns:cols,rows:shown.map(a=>[personOf(a),a.staff_id,jobsText(a,lang),(a.created_by_name??"—")+" "+day(a.created_at,lang),passwordState(lang,a.one_time_password),accountState(lang,a.state).text])});
 const save=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csvText(cols,table().rows)],{type:"text/csv;charset=utf-8"}));a.download="accounts.csv";a.click();URL.revokeObjectURL(a.href);};
 const known=new Set(all.map(a=>a.account_id)),before=(earlier.rows.accounts??[]).filter(r=>!known.has(r.key)),title=t("Staff accounts","Comptes du personnel");
 return <>
  <Head icon="users" title={title} sub={t("Who can sign in, with which job and until when.","Qui se connecte, avec quel poste et jusqu’à quand.")} id="admin-it-h"
   acts={prepares&&preparesAccounts(role)&&st.phase!=="forbidden"&&<Btn primary label={t("New account","Nouveau compte")} icon="plus" onClick={()=>router.push(pageHref("onboarding"))}/>}/>
  {st.list&&<WhoApproves list={st.list} lang={lang}/>}
  <div className="cx-card">
   {st.phase!=="ready"?<PhaseMessage bare phase={st.phase} lang={lang} onRetry={()=>void st.retry()}/>:<>
    {toGive.length>0&&<Warn title={t(`Waiting for a one-time password: ${toGive.length}`,`En attente d’un mot de passe à usage unique : ${toGive.length}`)}>{t("They are approved and cannot sign in yet. Select them, then give the passwords.","Ces personnes sont approuvées et ne peuvent pas encore se connecter. Sélectionnez-les, puis donnez les mots de passe.")} {active!==TO_GIVE&&<Btn label={t("Show them","Les afficher")} icon="key" onClick={()=>setTab(TO_GIVE)}/>}</Warn>}
    {again.length>0&&<Warn title={t(`First passwords that have ended: ${ended.length}, ending within 24 hours: ${ending.length}`,`Premiers mots de passe expirés : ${ended.length}, expirant dans les 24 heures : ${ending.length}`)}>{t("Select them, press Give one-time passwords, then hand over the new slips. The earlier slip of each person stops working.","Sélectionnez-les, appuyez sur Donner les mots de passe, puis remettez les nouvelles fiches. L’ancienne fiche de chaque personne ne marchera plus.")} <Btn label={t(`Select all of them (${again.length})`,`Les sélectionner tous (${again.length})`)} icon="key" disabled={busy!==null} onClick={()=>{setQ("");setTab(AGAIN);setPicked(new Set(again.map(a=>a.account_id)));}}/></Warn>}
    {(states.length>1||toGive.length>0||again.length>0)&&<div className="cx-chips" role="group" aria-label={title}>{[["",t("All","Tous"),all.length] as const,...(toGive.length?[[TO_GIVE,t("Waiting for a one-time password","En attente d’un mot de passe à usage unique"),toGive.length] as const]:[]),...(again.length?[[AGAIN,t("First password ended or ending soon","Premier mot de passe expiré ou bientôt expiré"),again.length] as const]:[]),...states.map(s=>[s,accountState(lang,s).text,all.filter(a=>a.state===s).length] as const)].map(([k,l,n])=>
     <button key={k||"all"} type="button" aria-pressed={active===k} onClick={()=>setTab(k)}>{l}<em>{n}</em></button>)}</div>}
    <div className="cx-bar fil"><label className="cx-search"><Ico name="search"/><input type="search" value={q} maxLength={80} placeholder={t("Name, staff ID or job","Nom, matricule ou poste")} aria-label={t("Search accounts","Rechercher un compte")} onChange={e=>setQ(e.target.value)}/></label>
     <label className="fsel">{t("Sort","Trier")}<select value={sort} onChange={e=>setSort(e.target.value)}><option value="">{t("As listed","Ordre initial")}</option><option value="name">{t("By name","Par nom")}</option></select></label>
     <span className="cx-count">{at.pages>1?`${at.from}–${at.to} / ${shown.length}`:`${shown.length} / ${all.length}`}</span></div>
    {pickable.length>0&&<div className="cx-form"><label className="chk"><input type="checkbox" checked={allPicked} onChange={e=>toggle(pickable.map(a=>a.account_id),e.target.checked)}/> {t("Select every account shown that has a next step for you","Sélectionner chaque compte affiché qui attend une étape de votre part")}</label></div>}
    {issue.length>0&&<div className="cx-row"><Btn primary label={busy!==null?t(`Making ${busy} of ${issue.length}…`,`Création ${busy} sur ${issue.length}…`):t(`Give one-time passwords (${issue.length})`,`Donner les mots de passe (${issue.length})`)} icon="key" haspopup disabled={busy!==null} onClick={()=>void give()}/></div>}
    <StaffRequestDecision requests={decidable} lang={lang} onDone={()=>{setPicked(new Set());void st.reload();}}/>
    {shown.length?<div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{title}</caption>
     <thead><tr><th scope="col"><span className="visually-hidden">{t("Select","Sélectionner")}</span></th>{cols.map(c=><th key={c} scope="col">{c}</th>)}<th scope="col"><span className="visually-hidden">{t("Open","Ouvrir")}</span></th></tr></thead>
     <tbody>{at.rows.map(a=><tr key={a.account_id}>
      <td data-l={t("Select","Sélectionner")}><div>{useful(a)&&<input type="checkbox" aria-label={t("Select ","Sélectionner ")+personOf(a)} checked={picked.has(a.account_id)} onChange={e=>toggle([a.account_id],e.target.checked)}/>}{single(a)&&<small>{alone(lang)}</small>}</div></td>
      <td data-l={cols[0]}><div><b>{personOf(a)}</b></div></td><td data-l={cols[1]}><div>{a.staff_id}</div></td><td data-l={cols[2]}><div>{jobsText(a,lang)||"—"}</div></td>
      <td data-l={cols[3]}><div>{a.created_by_name??"—"} · {day(a.created_at,lang)}</div></td><td data-l={cols[4]}><div>{passwordState(lang,a.one_time_password)}</div></td>
      <td data-l={cols[5]}><div><StatePill s={accountState(lang,a.state)}/>{st.changes.filter(c=>c.account_id===a.account_id).map(c=><small key={c.change_id}>{t("Waits for a decision: ","En attente d’une décision : ")+changeText(lang,c,st.jobs)}</small>)}</div></td>
      <td><div><Btn label={t("Open","Ouvrir")} icon="eye" onClick={()=>router.push(pageHref("accounts",a.account_id))}/></div></td></tr>)}</tbody></table></div>
     :<Empty text={all.length?t("No account matches.","Aucun compte ne correspond."):prepares?t("No account prepared yet. Start with New account.","Aucun compte préparé. Commencez par Nouveau compte."):t("No account prepared yet. The administrator prepares them.","Aucun compte préparé. L’administrateur les prépare.")}/>}
    <Pages at={at} total={shown.length} go={setPage} lang={lang}/>
    {st.list&&all.length>=st.list.limit&&<p className="fnote">{t(`The latest ${st.list.limit} accounts are shown.`,`Les ${st.list.limit} derniers comptes sont affichés.`)}</p>}
   </>}
  </div>
  <div className="listtools"><Btn label={t("Export","Exporter")} icon="download" disabled={!shown.length} onClick={save}/>
   <Btn label={t("Print list","Imprimer la liste")} icon="printer" haspopup disabled={!shown.length} onClick={()=>printRegister({title,table:table()},lang)}/></div>
  {before.length>0&&<Card title={t("Accounts opened earlier","Comptes ouverts auparavant")}>
   <p className="fnote">{t("Opened with the older form or at installation. They keep working and open on their own record.","Ouverts avec l’ancien formulaire ou à l’installation. Ils continuent de fonctionner et s’ouvrent sur leur fiche.")}</p>
   <div className="cx-tb"><table className="list-rows"><thead><tr><th scope="col">{cols[0]}</th><th scope="col">{cols[2]}</th><th scope="col">{cols[5]}</th><th scope="col"><span className="visually-hidden">{t("Open","Ouvrir")}</span></th></tr></thead>
    <tbody>{before.map(r=><tr key={r.key}><td data-l={cols[0]}><div><b>{r.title||r.v.name||"—"}</b></div></td><td data-l={cols[2]}><div>{r.v.job||"—"}</div></td><td data-l={cols[5]}><div><Pill code={r.st} lang={lang}/></div></td>
     <td><div><Btn label={t("Open","Ouvrir")} icon="eye" onClick={()=>router.push(pageHref("accounts",r.key))}/></div></td></tr>)}</tbody></table></div></Card>}
  {given&&<OneTimeSlips {...given} lang={lang} onClose={()=>setGiven(null)}/>}
 </>;
}

type LinkState="linked"|"waiting"|"none"|"no_file"|"unknown";
/** One staff account: its jobs, its link to the staff file and the PIN, password and lock actions. */
function AccountRecord({first,jobs,lang,role,onChange}:{first:StaffAccount;jobs:StaffJob[];lang:Lang;role:RoleKey;onChange:()=>unknown}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const router=useRouter();
 const [a,setA]=useState(first),[org,setOrg]=useState<Org|null>(null),[link,setLink]=useState<{state:LinkState;file:string|null}>({state:"unknown",file:null});
 const [dlg,setDlg]=useState<{kind:"add"}|{kind:"end";job:AccountJob}|{kind:"unlock"}|{kind:"pin"}|{kind:"password"}|null>(null),[given,setGiven]=useState<{slips:Slip[];refused:Refused}|null>(null);
 const [busy,setBusy]=useState(false),[failed,setFailed]=useState<Failed|null>(null);
 const notice=useSavedNotice(),say=notice.say;
 const load=useCallback(async()=>{const r=await readAccount(first.account_id);if(r.ok){setA(r.data.account);setFailed(null);}else setFailed(phaseOf(r));},[first.account_id]);
 useEffect(()=>{void load();},[load,first]);
 const [identity,setIdentity]=useState<OnboardingIdentity|"denied"|"failed"|null>(null);
 const fact=(v:(x:OnboardingIdentity)=>string)=>identity===null?"—":identity==="denied"?t("Your job does not show it","Votre poste ne l’affiche pas"):identity==="failed"?t("The staff file did not answer","Le dossier n’a pas répondu"):v(identity);
 const readLink=useCallback(async()=>{
  const f=await staffFileOf(first.staff_id);
  if(!f.ok){setLink({state:"unknown",file:null});return;}
  if(!f.data){setLink({state:"no_file",file:null});return;}
  const l=await loadAccountLink(f.data.id);
  void onboardingIdentity(f.data.id).then(r=>setIdentity(r.ok?r.data:r.kind==="forbidden"?"denied":"failed"));
  setLink({file:f.data.id,state:!l.ok?"unknown":l.data.linked?"linked":l.data.request?.status==="REQUESTED"?"waiting":"none"});
 },[first.staff_id]);
 useEffect(()=>{void readLink();void loadOrg().then(r=>{if(r.ok)setOrg(r.data);});},[readLink]);
 const changed=()=>{void load();void onChange();};
 const give=async()=>{setBusy(true);try{setGiven(await givePasswords([a]));}finally{setBusy(false);}changed();};
 const ask=async()=>{if(!link.file)return;setBusy(true);const r=await askHrLink(link.file,a.user_ref);setBusy(false);
  (r.ok?say:notice.fail)(r.ok?t("Human Resources were asked to link the staff file.","Le lien avec le dossier a été demandé aux ressources humaines."):t("The link could not be asked for. Try again.","Le lien n’a pas pu être demandé. Réessayez."));void readLink();};
 const requests=requestsWaiting([a]),mine=requests.filter(canDecide),block=requests.map(blockOf).find(Boolean);
 const dept=(id:string|null|undefined)=>org?departmentName(org.departments.find(d=>d.id===id)?.name,lang)??"—":id?t("Not shown","Non affiché"):"—";
 // A job is ended by whoever prepares accounts or may take access away (staff_administrator_authority_v1.sql).
 const prepares=mayPrepare(useAuthorities()),steps=useGrantSteps(),ends=prepares||!steps||steps.includes("REVOKE");
 const open=a.account_status==="ACTIVE",state=accountState(lang,a.state),cols=[t("Job","Poste"),t("Department","Service"),t("From","Du"),t("Until","Au"),t("State","État")];
 /** The account on paper: who, which jobs, and the state. Never a password or a PIN. */
 const print=()=>printRegister({title:t("Staff account","Compte du personnel")+" · "+personOf(a),sections:[
  {heading:t("Details","Détails"),rows:[[t("Name","Nom"),personOf(a)],[t("Staff ID","Matricule"),a.staff_id],[t("State","État"),state.text],[t("Human Resources file","Dossier RH"),words[link.state]],
   [t("Prepared by","Préparé par"),[a.created_by_name,a.created_at&&showTime(a.created_at)].filter(Boolean).join(" · ")],[t("Decided by","Décidé par"),[a.decided_by_name,a.decided_at&&showTime(a.decided_at)].filter(Boolean).join(" · ")]]},
  {heading:t("Jobs","Postes"),rows:a.jobs.map(j=>[jobName(j,lang),[dept(j.department_id),[day(j.starts_at,lang),day(j.ends_at,lang)||t("No end","Sans fin")].filter(Boolean).join(" – "),jobState(lang,j.status).text].filter(x=>x&&x!=="—").join(" · ")] as [string,string])}]},lang);
 const words:Record<LinkState,string>={linked:t("Linked: workday, roster and tasks work","Lié : journée, planning et tâches fonctionnent"),waiting:t("Waiting for Human Resources to accept (Waiting for me, Sign-in account links)","En attente d’acceptation par les ressources humaines (En attente pour moi, Comptes de connexion)"),
  none:t("Not linked yet","Pas encore lié"),no_file:t("No staff file carries this staff ID","Aucun dossier ne porte ce matricule"),unknown:t("Your job cannot read the staff file, or it did not answer","Votre poste ne peut pas lire le dossier, ou il n’a pas répondu")};
 return <>
  <p className="crumb"><button type="button" className="lnk" onClick={()=>router.push(pageHref("accounts"))}>{t("Staff accounts","Comptes du personnel")}</button> / {personOf(a)}</p>
  <Head icon="user-check" title={personOf(a)} sub={a.staff_id} id="admin-it-h" acts={<><StatePill s={state}/>
   {prepares&&open&&a.one_time_password!=="used"&&["ready_for_first_sign_in","not_started"].includes(a.state)&&<Btn primary label={a.one_time_password==="none"?t("Give the one-time password","Donner le mot de passe à usage unique"):t("Make a new one-time password","Créer un nouveau mot de passe")} icon="key" haspopup disabled={busy} onClick={()=>void give()}/>}
   {prepares&&open&&a.sign_in_locked&&<Btn primary label={t("Unlock","Débloquer")} icon="lock-open" haspopup onClick={()=>setDlg({kind:"unlock"})}/>}
   {prepares&&canResetPin(a,jobs)&&<Btn label={t("Reset PIN","Réinitialiser le PIN")} icon="key" haspopup onClick={()=>setDlg({kind:"pin"})}/>}
   {prepares&&open&&a.one_time_password==="used"&&a.state!=="no_current_job"&&<Btn label={t("New one-time password","Nouveau mot de passe à usage unique")} icon="key" haspopup onClick={()=>setDlg({kind:"password"})}/>}
   {prepares&&open&&<Btn label={t("Add a job","Ajouter un poste")} icon="plus" haspopup onClick={()=>setDlg({kind:"add"})}/>}
   {link.file&&identity!=="denied"&&<Btn label={t("Staff file","Dossier du personnel")} icon="user" onClick={()=>router.push(HR_PATH.file(link.file!))}/>}
   <Btn label={t("Print","Imprimer")} icon="printer" haspopup onClick={print}/>
   {prepares&&a.state==="refused"&&preparesAccounts(role)&&<Btn primary label={t("Correct and prepare again","Corriger et préparer de nouveau")} icon="pencil" onClick={()=>router.push(pageHref("onboarding",a.staff_id))}/>}</>}/>
  {failed&&<PhaseMessage phase={failed} lang={lang} onRetry={()=>void load()}/>}
  {open&&a.sign_in_locked&&<Warn title={t("Locked: this person cannot sign in","Bloqué : cette personne ne peut pas se connecter")}>{t("Check who is asking, then press Unlock.","Vérifiez l’identité de la personne, puis appuyez sur Débloquer.")}</Warn>}
  {a.state==="refused"&&<Warn title={t("Refused","Refusé")+(a.decided_by_name?" · "+a.decided_by_name:"")}>{a.decision_note}</Warn>}
  {requests.length>0&&<Card title={t("Waiting for approval","En attente d’approbation")}>
   {mine.length>0?<StaffRequestDecision requests={mine} lang={lang} onDone={changed}/>
    :<p>{t(`This waits for ${approverName(lang,a.approver)}. They have a notification.`,`En attente : ${approverName(lang,a.approver)}. Une notification a été envoyée.`)} {block?refusalText(lang,block):""}</p>}</Card>}
  <Card title={t("Details","Détails")}><Kv missing="—" rows={[[t("Name","Nom"),personOf(a)],[t("Staff ID","Matricule"),a.staff_id],
   [t("Identity document","Pièce d’identité"),fact(x=>documentName(lang,x.documentType))],[t("Document number","Numéro de la pièce"),fact(x=>x.documentNumber||notRecorded(lang))],
   [t("Employment reference","Référence d’emploi"),fact(x=>x.employmentReference||notRecorded(lang))],[t("Prepared by","Préparé par"),[a.created_by_name,a.created_at&&showTime(a.created_at)].filter(Boolean).join(" · ")],
   [t("Decided by","Décidé par"),[a.decided_by_name,a.decided_at&&showTime(a.decided_at)].filter(Boolean).join(" · ")],
   [t("One-time password","Mot de passe à usage unique"),passwordState(lang,a.one_time_password)+(a.one_time_password==="issued"&&a.one_time_password_expires_at?" · "+t("until ","jusqu’au ")+showTime(a.one_time_password_expires_at):"")],
   [t("Human Resources file","Dossier RH"),<span key="l">{words[link.state]} {link.state==="none"&&a.state!=="refused"&&<Btn label={t("Ask Human Resources to link it","Demander le lien aux RH")} icon="link" disabled={busy} onClick={()=>void ask()}/>}</span>]]}/></Card>
  <Card title={t("Jobs","Postes")}>
   <div className="cx-tb"><table className="list-rows"><thead><tr>{cols.map(c=><th key={c} scope="col">{c}</th>)}<th scope="col"><span className="visually-hidden">{t("Step","Étape")}</span></th></tr></thead>
    <tbody>{a.jobs.map(j=><tr key={j.assignment_id}><td data-l={cols[0]}><div><JobRights job={jobs.find(x=>x.code===j.code)} held={j} lang={lang}/></div></td><td data-l={cols[1]}><div>{dept(j.department_id)}</div></td>
     <td data-l={cols[2]}><div>{day(j.starts_at,lang)||"—"}</div></td><td data-l={cols[3]}><div>{day(j.ends_at,lang)||t("No end","Sans fin")}</div></td>
     <td data-l={cols[4]}><div><StatePill s={jobState(lang,j.status)}/>{j.decision_note&&<small>{j.decision_note}</small>}</div></td>
     <td><div>{ends&&["ACTIVE","NOT_STARTED"].includes(j.status)&&<Btn label={t("End this job","Mettre fin au poste")} icon="x" haspopup onClick={()=>setDlg({kind:"end",job:j})}/>}</div></td></tr>)}</tbody></table></div></Card>
  <Card title={t("Clinical steps still needed","Étapes cliniques encore nécessaires")}>
   {a.still_needed.length?<ul>{a.still_needed.map(x=>{const s=CLINICAL_STEPS[x.code];return <li key={x.code}>{s?s.text[lang==="fr"?1:0]:x.code.replaceAll("_"," ").toLowerCase()} {s&&<a className="lnk" href={screenPath(s.screen)}>{t("Open the page","Ouvrir la page")}</a>}</li>;})}</ul>
    :<Empty text={t("None for these jobs.","Aucune pour ces postes.")}/>}</Card>
  {dlg?.kind==="add"&&<AddJobDialog a={a} jobs={jobs} org={org} lang={lang} onClose={()=>setDlg(null)} onDone={()=>{setDlg(null);say(t("Asked. It waits for approval.","Demandé. En attente d’approbation."));changed();}}/>}
  {dlg?.kind==="end"&&<EndJobDialog job={dlg.job} lang={lang} onClose={()=>setDlg(null)} onDone={()=>{setDlg(null);say(t("The job is ended. The person is signed out.","Le poste est terminé. La personne est déconnectée."));changed();}}/>}
  {dlg?.kind==="unlock"&&<HelpDialog title={t("Unlock","Débloquer")} note={t("The person can sign in again at once with their own password or PIN.","La personne peut se reconnecter tout de suite avec son mot de passe ou son code.")} a={a} lang={lang} onClose={()=>setDlg(null)}
    send={async why=>{const r=await unlockAccount(a.account_id,why);if(!r.ok)return r.code;setDlg(null);say(t("Unlocked. The person can sign in.","Débloqué. La personne peut se connecter."));changed();return "";}}/>}
  {dlg?.kind==="pin"&&<HelpDialog title={t("Reset PIN","Réinitialiser le PIN")} note={t("The PIN stops working at once. The person signs in with their own password and chooses a new PIN. If they forgot the password too, use New one-time password.","Le PIN ne marche plus aussitôt. La personne se connecte avec son mot de passe et choisit un nouveau PIN. Si elle a aussi oublié le mot de passe, utilisez Nouveau mot de passe à usage unique.")} a={a} lang={lang} onClose={()=>setDlg(null)}
    send={async why=>{const r=await resetPin(a.account_id,why);if(!r.ok)return r.code;setDlg(null);say(t("PIN reset. The person signs in with their password and chooses a new PIN.","PIN réinitialisé. La personne se connecte avec son mot de passe et choisit un nouveau PIN."));changed();return "";}}/>}
  {dlg?.kind==="password"&&<HelpDialog title={t("New one-time password","Nouveau mot de passe à usage unique")} note={t("The person’s own password and PIN stop working, and they are signed out everywhere. They choose new ones at the next sign-in.","Le mot de passe et le code de la personne ne marchent plus, et elle est déconnectée partout. Elle en choisit de nouveaux à la prochaine connexion.")} a={a} lang={lang} onClose={()=>setDlg(null)}
    send={async why=>{const r=await replacePassword(a.account_id,why);if(!r.ok)return r.code;setDlg(null);setGiven({slips:[{account:a,password:r.data}],refused:[]});changed();return "";}}/>}
  {given&&<OneTimeSlips {...given} lang={lang} onClose={()=>setGiven(null)}/>}<Toast notice={notice}/>
 </>;
}

/** One step that helps a person sign in again, with the reason that the audit keeps. send answers the refusal code, or nothing when done. */
function HelpDialog({title,note,a,lang,onClose,send}:{title:string;note:string;a:StaffAccount;lang:Lang;onClose:()=>void;send:(why:string)=>Promise<string>}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [why,setWhy]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const go=async()=>{if(why.trim().length<5){setError(refusalText(lang,"reason_required"));return;}setBusy(true);const code=await send(why.trim());setBusy(false);if(code)setError(refusalText(lang,code));};
 return <Dialog title={title} onClose={onClose} closeLabel={t("Close","Fermer")}><form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();void go();}}>
  <p><b>{personOf(a)}</b> · {a.staff_id}</p><p className="fnote">{note}</p>
  <label><span>{t("Reason","Motif")} *</span><textarea rows={3} maxLength={300} value={why} aria-required="true" onChange={e=>setWhy(e.target.value)}/></label>
  <p role="alert">{error}</p><Btn type="submit" primary label={busy?t("Sending…","Envoi…"):title} icon="check" disabled={busy}/></form></Dialog>;
}
/** Adds a job with department and dates to an account. A job already held or waiting is not offered again. */
function AddJobDialog({a,jobs,org,lang,onClose,onDone}:{a:StaffAccount;jobs:StaffJob[];org:Org|null;lang:Lang;onClose:()=>void;onDone:()=>void}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [code,setCode]=useState(""),[head,setHead]=useState(false),[dept,setDept]=useState(a.jobs[0]?.department_id??""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const held=new Set(a.jobs.filter(j=>["ACTIVE","PENDING","NOT_STARTED"].includes(j.status)).map(j=>j.code)),job=jobs.find(j=>j.code===code);
 const send=async()=>{
  if(!code||!dept){setError(t("Choose the job and the department.","Choisissez le poste et le service."));return;}
  const startsAt=from?facilityInstant(from,"00:00"):undefined,endsAt=to?facilityInstant(to,"23:59"):undefined;
  if(startsAt===null||endsAt===null){setError(refusalText(lang,"invalid_date"));return;}
  setBusy(true);const r=await addJob(a.account_id,{job:{code,head:head&&job?.has_head_rights===true},departmentId:dept,departmentName:org?.departments.find(d=>d.id===dept)?.name,startsAt,endsAt});setBusy(false);
  if(r.ok)onDone();else setError(refusalText(lang,r.code));
 };
 return <Dialog title={t("Add a job","Ajouter un poste")} onClose={onClose} closeLabel={t("Close","Fermer")}><form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();void send();}}>
  <p><b>{personOf(a)}</b></p>
  <label><span>{t("Job","Poste")} *</span><select value={code} onChange={e=>{setCode(e.target.value);setHead(false);}}><option value="">—</option>{jobs.filter(j=>!held.has(j.code)).map(j=><option key={j.code} value={j.code}>{jobName(j,lang)}</option>)}</select></label>
  {job?.has_head_rights&&<label className="chk"><input type="checkbox" checked={head} onChange={e=>setHead(e.target.checked)}/> {t("Head of the department","Responsable du service")}</label>}
  {job&&<JobRights job={job} held={{...job,department_head:head}} lang={lang}/>}
  <label><span>{t("Department","Service")} *</span><select value={dept} onChange={e=>setDept(e.target.value)}><option value="">—</option>{(org?.departments??[]).map(d=><option key={d.id} value={d.id}>{departmentName(d.name,lang)}</option>)}</select></label>
  {!org&&<p className="fnote">{t("The departments are kept by Human Resources and are not shown here: your job may not read them, or they did not answer.","Les services sont tenus par les ressources humaines et ne sont pas affichés ici : votre poste ne peut pas les lire, ou ils n’ont pas répondu.")}</p>}
  <label><span>{t("Starts (empty: at once)","Début (vide : tout de suite)")}</span><DateInput type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
  <label><span>{t("Ends (empty: no end)","Fin (vide : sans fin)")}</span><DateInput type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
  <p role="alert">{error}</p>
  <Btn type="submit" primary label={busy?t("Sending…","Envoi…"):t("Send for approval","Envoyer pour approbation")} icon="send" disabled={busy}/></form></Dialog>;
}
function EndJobDialog({job,lang,onClose,onDone}:{job:AccountJob;lang:Lang;onClose:()=>void;onDone:()=>void}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [why,setWhy]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const send=async()=>{if(why.trim().length<5){setError(refusalText(lang,"reason_required"));return;}setBusy(true);const r=await endJob(job.assignment_id,why.trim());setBusy(false);if(r.ok)onDone();else setError(refusalText(lang,r.code));};
 return <Dialog title={t("End this job","Mettre fin au poste")} onClose={onClose} closeLabel={t("Close","Fermer")}><form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();void send();}}>
  <p><b>{jobName(job,lang)}</b></p><p className="fnote">{t("It ends at once: the person is signed out and loses the rights of this job.","Effet immédiat : la personne est déconnectée et perd les droits de ce poste.")}</p>
  <label><span>{t("Reason","Motif")} *</span><textarea rows={3} maxLength={300} value={why} aria-required="true" onChange={e=>setWhy(e.target.value)}/></label>
  <p role="alert">{error}</p><Btn type="submit" primary label={busy?t("Sending…","Envoi…"):t("End this job","Mettre fin au poste")} icon="check" disabled={busy}/></form></Dialog>;
}
