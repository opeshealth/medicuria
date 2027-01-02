"use client";
/**
 * Drawing 15 "Onboarding", connected: the administrator chooses one or several people from the HR staff files who have no account, checks the
 * proposed job of each, and prepares them in one go. Name, staff ID, department and position come from the HR file and are never typed again.
 * Each person is one audited command with its own id; the approver is told by the server; the HR file link is asked for straight after.
 */
import {useRouter} from "next/navigation";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Dw15} from "../../drawn/Dw15";
import {printRegister} from "../../print/print-register";
import {csvText} from "../../../lib/identity-and-access/admin-it/model";
import {DateInput} from "../../ui/DateInput";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {facilityInstant} from "../../../lib/facility-profile";
import {documentName,jobName,noAnswer,noAnswerWords,notRecorded,oneByOne,prepareAccount,proposedJob,refusalText,withoutAccount,type HrPerson,type Lang,type OnboardingIdentity,type StaffAccount} from "../../../lib/identity-and-access/staff-accounts";
import {departmentName,jobTitle} from "../../../lib/service-names";
import {askHrLink,loadHrStaff,onboardingIdentity,type HrStaff} from "../../../lib/identity-and-access/staff-hr";
import {JobRights} from "../StaffRequestDecision";
import {pageHref} from "./nav";
import {NoJobs,Warn,WhoApproves,phaseOf,useStaffAccounts,type Failed} from "./staff-parts";
import {Btn,Card,Empty,Head,Ico,PhaseMessage} from "./ui";
import css from "./admin-it.module.css";

type Choice={code:string;head:boolean};
type Line={id:string;name:string;account:StaffAccount|null;code:string;linked:boolean};
const MAX_JOBS=5,SHOWN=50;

/** The drawn identity check: what the HR file says of each chosen person, to compare with the document they show. Read one after the other, once each. */
function IdentityCheck({people,lang}:{people:readonly HrPerson[];lang:Lang}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [seen,setSeen]=useState<Record<string,OnboardingIdentity|"denied"|"failed">>({});const asked=useRef(new Set<string>());
 const ids=people.map(p=>p.id).join(",");
 useEffect(()=>{let live=true;void (async()=>{
  for(const id of ids?ids.split(","):[]){if(!live)return;if(asked.current.has(id))continue;asked.current.add(id);
   const r=await onboardingIdentity(id);setSeen(old=>({...old,[id]:r.ok?r.data:r.kind==="forbidden"?"denied":"failed"}));}
 })();return()=>{live=false;};},[ids]);
 if(!people.length)return null;
 const cols=[t("Name","Nom"),t("Identity document","Pièce d’identité"),t("Document number","Numéro de la pièce"),t("Employment reference","Référence d’emploi")];
 return <Card title={t("Identity check","Contrôle d’identité")}><div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{t("Identity check","Contrôle d’identité")}</caption>
  <thead><tr>{cols.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
  <tbody>{people.map(p=>{const x=seen[p.id];return <tr key={p.id}><td data-l={cols[0]}><div><b>{p.givenName} {p.familyName}</b></div></td>
   {typeof x==="object"?<><td data-l={cols[1]}><div>{documentName(lang,x.documentType)}</div></td><td data-l={cols[2]}><div className="tnum">{x.documentNumber||notRecorded(lang)}</div></td><td data-l={cols[3]}><div className="tnum">{x.employmentReference||notRecorded(lang)}</div></td></>
    :<td colSpan={3} data-l={cols[1]}><div>{x==="denied"?t("Kept by Human Resources: your job does not show it.","Gardé par les ressources humaines : votre poste ne l’affiche pas."):x==="failed"?t("The staff file did not answer.","Le dossier n’a pas répondu."):t("Loading…","Chargement…")}</div></td>}</tr>;})}</tbody></table></div>
  <p className="fnote">{t("Compare with the document the person shows. Something missing or wrong? Human Resources corrects it in the staff file.","Comparez avec la pièce présentée. Il manque quelque chose ou c’est faux ? Les ressources humaines le corrigent dans le dossier.")}</p></Card>;
}

export function StaffOnboardingPage({staffId}:{staffId?:string|null}){
 const [shell]=useShellLanguage();const lang:Lang=shell==="fr"?"fr":"en";
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const router=useRouter(),st=useStaffAccounts();
 const [hr,setHr]=useState<{phase:Failed|"ready";data:HrStaff|null}>({phase:"loading",data:null});
 const [q,setQ]=useState(staffId??""),[dept,setDept]=useState(""),[limit,setLimit]=useState(SHOWN);
 const [picked,setPicked]=useState<ReadonlySet<string>>(new Set()),[chosen,setChosen]=useState<Record<string,Choice[]>>({}),[from,setFrom]=useState(""),[to,setTo]=useState("");
 const [error,setError]=useState(""),[busy,setBusy]=useState<number|null>(null),[lines,setLines]=useState<Line[]|null>(null);
 const load=useCallback(async()=>{const r=await loadHrStaff();setHr(r.ok?{phase:"ready",data:r.data}:{phase:phaseOf(r),data:null});},[]);
 useEffect(()=>{void load();},[load]);
 // The staff files did not answer: they are asked again by themselves. A list that was read stays while people are being chosen.
 useAutoRefresh(load,hr.phase==="error"||hr.phase==="offline");
 const free=useMemo(()=>hr.data&&st.list?withoutAccount(hr.data.people,hr.data.linked,st.list.accounts):[],[hr.data,st.list]);
 /** Opened for one person (from their staff file or a notice): that person is already chosen, once; the choice stays theirs to change. */
 const asked=useRef(false);
 useEffect(()=>{if(asked.current||!staffId||!free.length)return;asked.current=true;
  const want=staffId.toLowerCase(),one=free.filter(p=>[p.id,p.staffNumber,p.staffId??""].some(x=>x.toLowerCase()===want));
  if(one.length===1)setPicked(new Set([one[0].id]));},[free,staffId]);
 const term=q.trim().toLowerCase();
 const shown=free.filter(p=>(!dept||p.departmentCode===dept)&&(!term||[p.givenName,p.familyName,p.staffNumber,p.staffId??"",p.positionTitle,jobTitle(p.positionTitle,lang)].join(" ").toLowerCase().includes(term)));
 const page=shown.slice(0,limit),jobsOf=(p:HrPerson):Choice[]=>chosen[p.id]??[{code:proposedJob(p.positionTitle,st.jobs),head:false}];
 const department=(p:HrPerson)=>hr.data?.org.departments.find(d=>d.code===p.departmentCode);
 const setJobs=(p:HrPerson,x:Choice[])=>setChosen(old=>({...old,[p.id]:x}));
 const toggle=(ids:string[],on:boolean)=>{setError("");setPicked(old=>{const x=new Set(old);for(const i of ids)if(on)x.add(i);else x.delete(i);return x;});};
 const people=free.filter(p=>picked.has(p.id)),allPicked=page.length>0&&page.every(p=>picked.has(p.id));
 const name=(p:HrPerson)=>p.givenName+" "+p.familyName;
 /* The file and the paper take everybody found, not only the part on the screen. */
 const table=()=>({columns:cols,rows:shown.map(p=>[name(p),p.staffId??p.staffNumber,departmentName(department(p)?.name??p.departmentCode,lang),jobTitle(p.positionTitle,lang)||"—",
  jobsOf(p).map(j=>st.jobs.find(x=>x.code===j.code)).map(j=>j?jobName(j,lang):"—").join(", ")])});
 const save=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csvText(cols,table().rows)],{type:"text/csv;charset=utf-8"}));a.download="onboarding.csv";a.click();URL.revokeObjectURL(a.href);};
 const send=async()=>{
  const noDept=people.filter(p=>!department(p)),noJob=people.filter(p=>!jobsOf(p).some(j=>j.code));
  if(noDept.length){setError(t("The department of the staff file is not in the hospital’s list. Correct it in Human Resources: ","Le service du dossier n’est pas dans la liste de l’hôpital. Corrigez-le aux ressources humaines : ")+noDept.map(name).join(", "));return;}
  if(noJob.length){setError(t("Choose a job for: ","Choisissez un poste pour : ")+noJob.map(name).join(", "));return;}
  const startsAt=from?facilityInstant(from,"00:00"):undefined,endsAt=to?facilityInstant(to,"23:59"):undefined;
  if(startsAt===null||endsAt===null){setError(refusalText(lang,"invalid_date"));return;}
  setError("");setBusy(0);setLines(null);
  try{
   const made=await oneByOne(people,p=>{const d=department(p)!;return prepareAccount({givenName:p.givenName,familyName:p.familyName,staffId:p.staffId??undefined,staffIdLetters:p.staffId?undefined:d.staffIdLetters,departmentId:d.id,departmentName:d.name,
    jobs:jobsOf(p).filter(j=>j.code).map(j=>({code:j.code,head:j.head&&st.jobs.find(x=>x.code===j.code)?.has_head_rights===true})),startsAt,endsAt});},setBusy);
   const out:Line[]=[];
   // An HR file without a sign-in staff ID gets the one the account received only through the link, so the link is asked for each time.
   for(const {item,result} of made)out.push({id:item.id,name:name(item),account:result.ok?result.data.account:null,code:result.ok?"":result.code,linked:result.ok?(await askHrLink(item.id,result.data.account.user_ref)).ok:false});
   setLines(out);setPicked(new Set(out.filter(x=>x.code).map(x=>x.id)));
  }finally{setBusy(null);}
  void st.reload();void load();
 };
 const phase=st.phase!=="ready"?st.phase:hr.phase!=="ready"?hr.phase:null;
 const cols=[t("Name","Nom"),t("Staff ID","Matricule"),t("Department","Service"),t("Position in HR","Fonction aux RH"),t("Jobs","Postes")];
 const good=lines?.filter(x=>!x.code)??[],bad=lines?.filter(x=>x.code&&!noAnswer(x.code))??[],unknown=lines?.filter(x=>x.code&&noAnswer(x.code))??[],unlinked=good.filter(x=>!x.linked);
 return <Dw15 className={css.root}>
  <Head icon="user-check" title={t("Onboarding and verification","Intégration et vérification")} sub={t("Choose people from the Human Resources files and give each a job.","Choisissez des personnes dans les dossiers RH et donnez un poste à chacune.")} id="admin-it-h"
   acts={<><Btn label={t("Staff accounts","Comptes du personnel")} icon="users" onClick={()=>router.push(pageHref("accounts"))}/>
    {!phase&&<Btn label={t("Print list","Imprimer la liste")} icon="printer" haspopup disabled={!shown.length} onClick={()=>printRegister({title:t("Staff without an account","Personnel sans compte"),filters:[dept&&departmentName(hr.data?.org.departments.find(d=>d.code===dept)?.name??dept,lang),q.trim()].filter(Boolean),table:table()},lang)}/>}</>}/>
  {st.list&&<WhoApproves list={st.list} lang={lang}/>}
  {st.phase==="ready"&&<NoJobs lang={lang} jobs={st.jobs} read={st.jobsRead}/>}
  <div aria-live="polite">{lines&&<Card title={t("Result","Résultat")}>
   {good.length>0&&<p><Ico name="circle-check"/> <b>{t(`Prepared and sent for approval (${good.length}): `,`Préparés et envoyés pour approbation (${good.length}) : `)}</b>{good.map(x=>x.name+" ("+x.account!.staff_id+")").join(", ")}</p>}
   {unlinked.length>0&&<Warn title={t("The link with the staff file was not asked for:","Le lien avec le dossier n’a pas été demandé :")}>{unlinked.map(x=>x.name).join(", ")}. {t("Open the account and press Ask Human Resources to link it.","Ouvrez le compte et appuyez sur Demander le lien aux RH.")}</Warn>}
   {bad.length>0&&<div role="alert"><b>{t("Not prepared:","Non préparés :")}</b><ul>{bad.map(x=><li key={x.id}><b>{x.name}</b>: {refusalText(lang,x.code)}</li>)}</ul></div>}
   {unknown.length>0&&<p role="alert"><b>{noAnswerWords(lang)[0]}</b> {unknown.map(x=>x.name).join(", ")}. {noAnswerWords(lang)[1]}</p>}</Card>}</div>
  {phase?<PhaseMessage phase={phase} lang={lang} onRetry={()=>{void st.retry();void load();}}/>:<>
   <div className="cx-card">
    <div className="cx-bar fil"><label className="cx-search"><Ico name="search"/><input type="search" value={q} maxLength={80} placeholder={t("Name, staff number or position","Nom, numéro ou fonction")} aria-label={t("Search staff without an account","Rechercher parmi le personnel sans compte")} onChange={e=>{setQ(e.target.value);setLimit(SHOWN);}}/></label>
     <label className="fsel">{t("Department","Service")}<select value={dept} onChange={e=>{setDept(e.target.value);setLimit(SHOWN);}}><option value="">{t("All","Tous")}</option>{(hr.data?.org.departments??[]).map(d=><option key={d.id} value={d.code}>{departmentName(d.name,lang)}</option>)}</select></label>
     <span className="cx-count">{t(`${shown.length} without an account`,`${shown.length} sans compte`)}</span></div>
    {page.length?<>
     <div className={css.pickAll}><label className="chk"><input type="checkbox" checked={allPicked} disabled={busy!==null} onChange={e=>toggle(page.map(p=>p.id),e.target.checked)}/> {t(`Select the ${page.length} people shown`,`Sélectionner les ${page.length} personnes affichées`)}</label></div>
     <div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{t("Staff without an account","Personnel sans compte")}</caption>
      <thead><tr><th scope="col"><span className="visually-hidden">{t("Select","Sélectionner")}</span></th>{cols.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
      <tbody>{page.map(p=>{const js=jobsOf(p);return <tr key={p.id}>
       <td data-l={t("Select","Sélectionner")}><div><input type="checkbox" aria-label={t("Select ","Sélectionner ")+name(p)} checked={picked.has(p.id)} disabled={busy!==null} onChange={e=>toggle([p.id],e.target.checked)}/></div></td>
       <td data-l={cols[0]}><div><b>{name(p)}</b></div></td><td data-l={cols[1]}><div>{p.staffId??t("Given with the account","Donné avec le compte")}<small>{p.staffNumber}</small></div></td>
       <td data-l={cols[2]}><div>{departmentName(department(p)?.name??p.departmentCode,lang)}</div></td><td data-l={cols[3]}><div>{jobTitle(p.positionTitle,lang)||"—"}</div></td>
       {/* One 44px control in the cell, no box around it; the "Head of the department" tick stands on the line of the select. */}
       <td data-l={cols[4]}><div className={css.jobs}>{js.map((j,i)=>{const job=st.jobs.find(x=>x.code===j.code);const put=(x:Partial<Choice>)=>{setJobs(p,js.map((o,k)=>k===i?{...o,...x}:o));setError("");};return <div key={i} className={css.job}>
        <select aria-label={t("Job of ","Poste de ")+name(p)+(i?" "+(i+1):"")} value={j.code} disabled={busy!==null} onChange={e=>put({code:e.target.value,head:false})}><option value="">{t("Choose a job","Choisir un poste")}</option>
         {st.jobs.filter(x=>x.code===j.code||!js.some(o=>o.code===x.code)).map(x=><option key={x.code} value={x.code}>{jobName(x,lang)}</option>)}</select>
        {job?.has_head_rights&&<label className="chk"><input type="checkbox" checked={j.head} disabled={busy!==null} onChange={e=>put({head:e.target.checked})}/> {t("Head of the department","Responsable du service")}</label>}
        {job&&picked.has(p.id)&&<JobRights job={job} held={{...job,department_head:j.head}} lang={lang}/>}
        {i>0&&<Btn label={t("Remove this job","Retirer ce poste")} icon="x" disabled={busy!==null} onClick={()=>setJobs(p,js.filter((_,k)=>k!==i))}/>}</div>;})}
        {picked.has(p.id)&&js.length<MAX_JOBS&&js[js.length-1]?.code&&<Btn label={t("Another job","Un autre poste")} icon="plus" disabled={busy!==null} onClick={()=>setJobs(p,[...js,{code:"",head:false}])}/>}</div></td></tr>;})}</tbody></table></div>
     {shown.length>page.length&&<div className="cx-row"><Btn label={t(`Show more (${shown.length-page.length})`,`Afficher plus (${shown.length-page.length})`)} icon="plus" onClick={()=>setLimit(n=>n+SHOWN)}/></div>}
    </>:<Empty text={free.length?t("Nobody matches.","Personne ne correspond."):hr.data&&!hr.data.people.length?t("Human Resources has no staff file yet. Human Resources creates the files first; then accounts are prepared here.","Les ressources humaines n’ont encore aucun dossier. Elles créent d’abord les dossiers ; les comptes se préparent ensuite ici.")
     :t("Everyone in the Human Resources files has an account or a request.","Chaque personne des dossiers RH a un compte ou une demande.")}/>}
    <div className="listtools"><Btn label={t("Export","Exporter")} icon="download" disabled={!shown.length} onClick={save}/></div>
    <p className="fnote">{t("Somebody missing? Human Resources must create the staff file first.","Quelqu’un manque ? Les ressources humaines doivent d’abord créer le dossier.")}</p>
   </div>
   <IdentityCheck people={people} lang={lang}/>
   <Card title={t("Prepare the accounts","Préparer les comptes")}><form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();void send();}}>
    <label><span>{t("Starts (empty: as soon as approved)","Début (vide : dès l’approbation)")}</span><DateInput type="date" value={from} disabled={busy!==null} onChange={e=>setFrom(e.target.value)}/></label>
    <label><span>{t("Ends (empty: no end)","Fin (vide : sans fin)")}</span><DateInput type="date" value={to} disabled={busy!==null} onChange={e=>setTo(e.target.value)}/></label>
    <p className="fnote">{t("These dates apply to everyone selected. Prepare people with other dates separately.","Ces dates valent pour toutes les personnes choisies. Préparez à part celles qui ont d’autres dates.")}</p>
    <p role="alert">{error}</p>
    <Btn type="submit" primary icon="send" disabled={!people.length||busy!==null} label={busy!==null?t(`Sending ${busy} of ${people.length}…`,`Envoi ${busy} sur ${people.length}…`):t(`Prepare ${people.length} and send for approval`,`Préparer ${people.length} et envoyer pour approbation`)}/>
   </form></Card></>}
 </Dw15>;
}
