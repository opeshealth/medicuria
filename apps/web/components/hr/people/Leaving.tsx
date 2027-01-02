"use client";
/**
 * People who leave the hospital, in the drawn pieces of the HR pages (9-hr.html): the list, one case with its checklist, and the card of the
 * staff file. Every right and every rule is the HR service's; this file shows its answer and never says "closed" before the sign-in
 * service has confirmed it.
 */
import {Ban,Check,CircleCheck,ClipboardList,DoorOpen,FolderOpen,KeyRound,Printer,RefreshCw,Siren,UserMinus,X} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {call,newKey,type Failure,type Result} from "../../../lib/hr/client";
import {accessProblem,daysLeft,hospitalMoment,LEAVING_ACCESS,LEAVING_REASONS,LEAVING_STATUS,LEAVING_STEPS,leavingListPath,leavingPath,leavingRefusal,OPEN_WORK,openWorkRemains,openWorkUrl,parseOpenWork,type OpenWork,type LeavingAccess,type LeavingCase,type LeavingRow,type LeavingStep} from "../../../lib/hr/people/leaving";
import {picksLeft} from "../../../lib/identity-and-access/picks-left";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {DwCard,DwChips,DwEmpty,DwHead,DwKv,DwNote,DwPages,DwPill,DwTable,DwWho} from "../dw/Dw";
import {M24} from "../ui";
import {Btn,Row} from "./blocks";
import {PeopleFrame,usePeople,type FormSpec} from "./Frame";
import {fmtDate} from "./lists";
import {departmentName,jobTitle} from "../../../lib/service-names";

type Loaded<T>={phase:"loading"}|{phase:"ready";data:T}|{phase:"failed";failure:Failure};
const SIZE=25;
const nameOf=(x:{givenName:string;familyName:string})=>`${x.givenName} ${x.familyName}`;

/** Reads one address; `again` reads it anew and keeps what is on the page meanwhile. */
function useRead<T>(path:string,query?:Record<string,string|number>):[Loaded<T>,()=>void,(d:T)=>void]{
 const [st,setSt]=useState<Loaded<T>>({phase:"loading"});const [n,setN]=useState(0);const q=JSON.stringify(query??{});
 useEffect(()=>{
  const c=new AbortController();
  void call<T>("GET",path,{query:JSON.parse(q),signal:c.signal}).then(r=>{if(!c.signal.aborted)setSt(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});});
  return()=>c.abort();
 },[path,q,n]);
 return [st,useCallback(()=>setN(x=>x+1),[]),useCallback((d:T)=>setSt({phase:"ready",data:d}),[])];
}
/** Sends one command and puts the refusal in words the person can act on. */
async function send<T>(path:string,body:unknown,key:string,fr:boolean):Promise<Result<T>>{
 const r=await call<T>("POST",path,{body,key});
 if(r.ok)return r;
 const text=leavingRefusal(r.code,r.details,fr);
 return text?{...r,code:"local",details:[text]}:r;
}
function Unread({failure,again}:{failure:Failure;again:()=>void}){
 const {t}=usePeople();
 const why=failure.kind==="forbidden"?t("Your role does not show this.","Votre rôle ne permet pas de voir ceci."):failure.kind==="notfound"?t("This was not found.","Introuvable."):t("The HR service did not answer.","Le service RH n’a pas répondu.");
 return <DwNote tone="warn">{why} <Btn label={t("Try again","Réessayer")} onClick={again}/></DwNote>;
}
function AccessPill({access}:{access:LeavingAccess}){
 const {t}=usePeople();const w=LEAVING_ACCESS[access.state]??LEAVING_ACCESS.OPEN!;
 return <DwPill tone={w[2]}>{t(w[0],w[1])}</DwPill>;
}
function StatusPill({status}:{status:string}){
 const {t}=usePeople();const w=LEAVING_STATUS[status];
 return <DwPill tone={w?.[2]??"rou"}>{w?t(w[0],w[1]):status}</DwPill>;
}
const reasonWord=(k:string,fr:boolean)=>{const r=LEAVING_REASONS.find(x=>x[0]===k);return r?r[fr?2:1]:k;};

// ------------------------------------------------------------------ the staff file
/** The one form that starts a leaving, for the card and the button at the top of the file. */
export function startLeavingSpec({t,fr,staffId,name,number,secondPerson,onDone}:{t:(en:string,fr:string)=>string;fr:boolean;staffId:string;name:string;/** The staff ID, which is the sign-in ID. */number:string;/** The setting leaving_second_person_required, when the page has read it. */secondPerson?:boolean;onDone:()=>void}):FormSpec{
 return {title:t("Start leaving","Lancer le départ"),intro:name,icon:DoorOpen,ok:t("Record the leaving","Enregistrer le départ"),
  fields:[{k:"kind",label:t("Reason for leaving","Motif du départ"),type:"select",req:true,opts:LEAVING_REASONS.map(r=>[r[0],r[fr?2:1]])},
   {k:"lastDay",label:t("Last working day","Dernier jour de travail"),type:"date",req:true},{k:"reason",label:t("Explanation","Explication"),type:"area",req:true},
   {k:"urgent",label:t("Take the access away now?","Retirer l’accès maintenant ?"),type:"select",req:true,opts:[["NO",t("No, the access ends on the last day","Non, l’accès se termine le dernier jour")],["YES",t("Yes, urgent removal: now, without waiting","Oui, retrait urgent : maintenant, sans attendre")]]}],
  initial:{urgent:"NO"},note:(secondPerson===undefined?t("Unless the hospital chose otherwise, a second person approves the leaving.","Sauf choix contraire de l’hôpital, une seconde personne approuve le départ."):secondPerson?t("A second person approves the leaving.","Une seconde personne approuve le départ."):t("One person is enough here: nobody else has to approve the leaving.","Une seule personne suffit ici : personne d’autre n’a à approuver le départ."))
   +" "+t("An urgent removal closes the sign-in at once.","Un retrait urgent ferme l’accès tout de suite."),noteRead:()=>picksLeft("staff",number,fr),
  run:(v,key)=>send(`staff/${staffId}/leaving`,{kind:v.kind,lastDay:v.lastDay,reason:v.reason,urgent:v.urgent==="YES"},key,fr),onDone,said:()=>t("The leaving is recorded.","Le départ est enregistré.")};
}
/** The leaving card of a person's file: start a leaving, or open the one there is. */
export function StaffLeaving({staffId,name,number,ended}:{staffId:string;name:string;number:string;ended:boolean}){
 const {t,lang,caps,openForm}=usePeople();const fr=lang==="fr";
 const [st,again]=useRead<{leaving:LeavingCase|null;secondPersonRequired:boolean}>(`staff/${staffId}/leaving`);
 const title=t("Leaving the hospital","Quitter l’hôpital");
 if(st.phase==="loading")return <DwCard title={title}><p className="fnote" role="status">{t("Loading…","Chargement…")}</p></DwCard>;
 if(st.phase==="failed")return <DwCard title={title}><Unread failure={st.failure} again={again}/></DwCard>;
 const c=st.data.leaving,open=!!c&&(c.status==="REQUESTED"||c.status==="APPROVED");
 const start=()=>openForm(startLeavingSpec({t,fr,staffId,name,number,secondPerson:st.data.secondPersonRequired,onDone:again}));
 return <DwCard title={title}>
  {c?<DwKv rows={[[t("Status","Statut"),<StatusPill key="s" status={c.status}/>],[t("Last working day","Dernier jour de travail"),fmtDate(c.lastDay,lang)],[t("Reason","Motif"),reasonWord(c.reasonKind,fr)],[t("Sign-in","Connexion"),<AccessPill key="a" access={c.access}/>]]}/>
   :<DwEmpty>{t("No leaving recorded.","Aucun départ enregistré.")}</DwEmpty>}
  <Row>{c&&<Btn label={t("Open the leaving","Ouvrir le départ")} icon={FolderOpen} href={leavingPath(c.id)}/>}
   {!open&&!ended&&(caps.can(M24.staffManage)||caps.can(M24.staffApprove))&&<Btn label={t("Start leaving","Lancer le départ")} icon={DoorOpen} onClick={start}/>}</Row>
 </DwCard>;
}

// ------------------------------------------------------------------ the list
export function LeavingListPage({profile}:{profile?:string|null}){return <PeopleFrame profile={profile}><LeavingList/></PeopleFrame>;}
function LeavingList(){
 const {t,lang,openPreview,fail}=usePeople();const fr=lang==="fr";const zone=useFacilityProfile().timeZone??"";const [printing,setPrinting]=useState(false);
 const [status,setStatus]=useState("OPEN");const [page,setPage]=useState(0);
 const [st,again]=useRead<{items:LeavingRow[];total:number}>("leavings",{status,page,size:SIZE});
 const today=new Date().toLocaleDateString("en-CA",{timeZone:zone||"UTC"});
 const when=(x:LeavingRow)=>{const n=daysLeft(x.lastDay,today);return status!=="OPEN"?"":n<0?t("the last day has passed","le dernier jour est passé"):n===0?t("today","aujourd’hui"):n===1?t("tomorrow","demain"):t(`in ${n} days`,`dans ${n} jours`);};
 const said=(w:readonly unknown[]|undefined,code:string)=>w?String(w[fr?1:0]):code;
 /** Every page of the list that is open, on the list paper. */
 const print=async()=>{
  setPrinting(true);const all:LeavingRow[]=[];let total=0;
  for(let p=0;p<40;p++){
   const r=await call<{items:LeavingRow[];total:number}>("GET","leavings",{query:{status,page:p,size:SIZE}});
   if(!r.ok){setPrinting(false);fail(t("The list could not be read, so nothing was printed.","La liste n’a pas pu être lue : rien n’a été imprimé."));return;}
   all.push(...r.data.items);total=r.data.total;if(!r.data.items.length||all.length>=total)break;
  }
  setPrinting(false);const name=t("People leaving","Départs du personnel");
  openPreview({name,no:status==="OPEN"?t("Leaving soon","Départs à venir"):t("Finished","Terminés"),title:name,body:<><table><thead><tr>{[t("Person","Personne"),t("Job","Poste"),t("Department","Service"),t("Last working day","Dernier jour"),t("Reason","Motif"),t("Status","Statut"),t("Steps","Étapes"),t("Sign-in","Connexion")].map(h=><th key={h}>{h}</th>)}</tr></thead>
   <tbody>{all.map(x=><tr key={x.id}><td>{nameOf(x)}</td><td>{jobTitle(x.positionTitle,lang)}</td><td>{departmentName(x.department,lang)}</td><td>{fmtDate(x.lastDay,lang)}</td><td>{reasonWord(x.reasonKind,fr)}</td><td>{said(LEAVING_STATUS[x.status],x.status)}</td><td>{`${x.stepsDone} / ${x.stepsRequired}`}</td><td>{said(LEAVING_ACCESS[x.access.state]??LEAVING_ACCESS.OPEN,x.access.state)}</td></tr>)}</tbody></table>
   <p>{all.length<total?t(`This list is not complete: ${all.length} of ${total} are printed.`,`Cette liste n’est pas complète : ${all.length} sur ${total} sont imprimés.`):t(`Total: ${total}`,`Total : ${total}`)}</p></>});
 };
 return <div className="cx">
  <DwHead title={t("People leaving","Départs du personnel")} acts={<Btn label={t("Print list","Imprimer la liste")} icon={Printer} disabled={printing||st.phase!=="ready"||!st.data.items.length} title={t("Nothing to print","Rien à imprimer")} onClick={()=>void print()}/>} sub={t("Last working day, steps to finish and sign-in of each person.","Dernier jour, étapes à terminer et accès de chaque personne.")} icon={UserMinus}/>
  <DwChips label={t("Show","Afficher")} value={status} onChange={k=>{setStatus(k);setPage(0);}} chips={[{key:"OPEN",label:t("Leaving soon","Départs à venir")},{key:"FINISHED",label:t("Finished","Terminés")}]}/>
  <DwCard label={t("People leaving","Départs du personnel")}>
   {st.phase==="loading"?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:st.phase==="failed"?<Unread failure={st.failure} again={again}/>:st.data.items.length===0?<DwEmpty>{t("Nobody in this list.","Personne dans cette liste.")}</DwEmpty>:<>
    <DwTable label={t("People leaving","Départs du personnel")} cols={[t("Person","Personne"),t("Last working day","Dernier jour"),t("Status","Statut"),t("Steps","Étapes"),t("Sign-in","Connexion"),""]} keys={st.data.items.map(x=>x.id)}
     rows={st.data.items.map(x=>[<DwWho key="w" name={nameOf(x)} sub={`${jobTitle(x.positionTitle,lang)} · ${departmentName(x.department,lang)}`}/>,<span key="d"><b>{fmtDate(x.lastDay,lang)}</b><small>{[reasonWord(x.reasonKind,fr),when(x)].filter(Boolean).join(" · ")}</small></span>,
      <StatusPill key="s" status={x.status}/>,`${x.stepsDone} / ${x.stepsRequired}`,<AccessPill key="a" access={x.access}/>,<Btn key="o" label={t("Open","Ouvrir")} icon={FolderOpen} href={leavingPath(x.id)}/>])}/>
    <DwPages page={page} size={SIZE} total={st.data.total} onPage={setPage} previous={t("Previous","Précédent")} next={t("Next","Suivant")}/></>}
  </DwCard></div>;
}

// ------------------------------------------------------------------ the open clinical work of the person
type WorkRead={phase:"loading"}|{phase:"ready";data:OpenWork}|{phase:"failed";forbidden:boolean};
/**
 * The work the person still holds, counted by the clinical service (counts only, no patient). Human Resources cannot read it itself: this card
 * reads it with the reader's own right there, and "Record" writes what was read, and who takes it over, on the case. Nothing read is shown as
 * unknown, never as none.
 */
function OpenWorkCard({c,moment,record}:{c:LeavingCase;moment:(v:string|null|undefined)=>string;record:(w:OpenWork)=>void}){
 const {t}=usePeople();
 const [st,setSt]=useState<WorkRead>({phase:"loading"});const [n,setN]=useState(0);
 const live=c.status==="REQUESTED"||c.status==="APPROVED";
 useEffect(()=>{
  if(!live)return;
  const ctl=new AbortController();setSt({phase:"loading"});
  void fetch(openWorkUrl(c.staffId,c.accountRef),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal:ctl.signal})
   .then(async r=>{const data=r.ok?parseOpenWork(await r.json()):null;if(!ctl.signal.aborted)setSt(data?{phase:"ready",data}:{phase:"failed",forbidden:r.status===403});})
   .catch(()=>{if(!ctl.signal.aborted)setSt({phase:"failed",forbidden:false});});
  return()=>ctl.abort();
 },[c.staffId,c.accountRef,live,n]);
 const rec=c.clinicalWork.recorded??null,remains=openWorkRemains(rec),block=c.clinicalWork.rule==="BLOCK";
 const table=(groups:OpenWork["groups"],links:boolean)=><DwTable label={t("Open work","Travail en cours")} cols={[t("Work","Travail"),t("Open","En cours"),t("Stops the care of a patient","Bloque les soins d’un patient"),""]} keys={groups.map(g=>g.key)}
  rows={groups.map(g=>{const w=OPEN_WORK[g.key]??[g.key,g.key,null];return [t(w[0],w[1]),<b key="n" data-open-work-count={g.key}>{g.count}</b>,
   g.blocksCare?<DwPill key="b" tone={g.count>0?"urg":"ok"}>{g.count>0?t("Yes","Oui"):t("None open","Rien en cours")}</DwPill>:<DwPill key="b" tone="rou">{t("No","Non")}</DwPill>,
   links&&w[2]&&g.count>0?<Btn key="o" label={t("Open the screen","Ouvrir l’écran")} icon={FolderOpen} href={w[2]}/>:""];})}/>;
 return <DwCard title={t("Open clinical work","Travail clinique en cours")} extra={<DwPill tone={!remains?"ok":block?"urg":"warn"}>{!rec?t("Not recorded","Non enregistré"):!remains?t("Handed over","Transmis"):t("Work remains","Du travail reste")}</DwPill>}>
  {live&&(st.phase==="loading"?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>
   :st.phase==="failed"?<DwNote tone="warn">{st.forbidden?t("Your role cannot read the open work of this person at the clinical service. The administrator or the hospital director can. This does not mean that there is none.","Votre rôle ne peut pas lire le travail en cours de cette personne auprès du service clinique. L’administrateur ou le directeur de l’hôpital le peut. Cela ne veut pas dire qu’il n’y en a pas.")
     :t("The clinical service did not answer. This does not mean that there is no open work.","Le service clinique n’a pas répondu. Cela ne veut pas dire qu’il n’y a pas de travail en cours.")} <Btn label={t("Try again","Réessayer")} onClick={()=>setN(x=>x+1)}/></DwNote>
   :<>
    {!st.data.hasAccount&&<DwNote tone="warn">{t("This person has no sign-in account: only department tasks can be counted.","Cette personne n’a pas de compte de connexion : seules les tâches du service peuvent être comptées.")}</DwNote>}
    {table(st.data.groups,true)}
    <p className="fnote">{t("Counted now, without any patient name. The screens show all the work of their kind, not only this person’s. Imaging results, appointments and approvals are not counted here: ask the head of department.",
     "Compté maintenant, sans aucun nom de patient. Les écrans montrent tout le travail de leur genre, pas seulement celui de cette personne. Les résultats d’imagerie, rendez-vous et approbations ne sont pas comptés ici : demandez au chef de service.")}</p>
    <Row>{c.can.confirmSteps&&<Btn kind="p" label={t("Record the list and who takes over","Enregistrer la liste et qui reprend")} icon={ClipboardList} onClick={()=>record(st.data)}/>}
     <Btn label={t("Count again","Recompter")} icon={RefreshCw} onClick={()=>setN(x=>x+1)}/></Row></>)}
  {rec?<><DwKv rows={[[t("Recorded","Enregistré"),`${moment(rec.recordedAt)} · ${rec.recordedByName??t("Name not on file","Nom non enregistré")}`],
    [t("Takes the work over","Reprend le travail"),rec.successorName||t("Nobody named","Personne n’est nommé")],...(rec.note?[[t("Note","Note"),rec.note] as [string,string]]:[])]}/>
   {!live&&table(rec.groups,false)}</>
   :<DwNote tone="warn">{t("Nobody has recorded the open work of this person on this leaving yet. Not recorded means unknown, not none.","Personne n’a encore enregistré le travail en cours de cette personne sur ce départ. Non enregistré veut dire inconnu, pas aucun.")}</DwNote>}
  {live&&remains&&<DwNote tone={block?"urg":"warn"}>{block?t("This hospital closes a leaving only when no work that stops the care of a patient remains, or a successor is named.","Cet hôpital ne clôt un départ que s’il ne reste aucun travail bloquant les soins d’un patient, ou si un successeur est nommé.")
   :t("The leaving can be closed, and its record will keep this list and say that work remained.","Le départ peut être clos ; son dossier gardera cette liste et dira qu’il restait du travail.")}</DwNote>}
 </DwCard>;
}

// ------------------------------------------------------------------ one case
export function LeavingCasePage({profile,id}:{profile?:string|null;id:string}){return <PeopleFrame profile={profile}><LeavingFile id={id}/></PeopleFrame>;}
function LeavingFile({id}:{id:string}){
 const {t,lang,openForm,say}=usePeople();const fr=lang==="fr";const zone=useFacilityProfile().timeZone??"";
 const [st,again,put]=useRead<LeavingCase>(`leavings/${encodeURIComponent(id)}`);
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 // The answer of the sign-in service arrives in the background: read again while it is awaited.
 const waiting=st.phase==="ready"&&(st.data.access.state==="NOT_CLOSED_YET"||st.data.access.state==="ASKING_AGAIN");
 useEffect(()=>{if(!waiting)return;const i=setInterval(again,20_000);return()=>clearInterval(i);},[waiting,again]);
 if(st.phase==="loading")return <p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;
 if(st.phase==="failed")return <Unread failure={st.failure} again={again}/>;
 const c=st.data,moment=(v:string|null|undefined)=>hospitalMoment(v,zone,fr);
 const base=`leavings/${c.id}`;
 const now=async(path:string,done:string)=>{
  if(busy)return;setBusy(true);setError("");
  const r=await send<LeavingCase>(`${base}/${path}`,{},newKey(),fr);setBusy(false);
  if(r.ok){put(r.data);say(done);}else setError(r.code==="local"?r.details[0]!:t("The HR service did not accept this. Open the page again and check.","Le service RH n’a pas accepté. Rouvrez la page et vérifiez."));
 };
 const ask=(title:string,path:string,ok:string,body:(v:Record<string,string>)=>unknown,o:{label?:string;intro?:string;req?:boolean;initial?:Record<string,string>}={}):FormSpec=>({title,intro:o.intro,ok,initial:o.initial,
  fields:[{k:"note",label:o.label??t("Reason","Motif"),type:"area",req:o.req!==false}],run:(v,key)=>send<LeavingCase>(`${base}/${path}`,body(v),key,fr),onDone:again,said:()=>t("Saved.","Enregistré.")});
 const stepForm=(s:LeavingStep,state:"DONE"|"NOT_NEEDED"|"OPEN")=>{
  const clinical=s.step==="CLINICAL_WORK"&&state==="DONE",w=LEAVING_STEPS[s.step]??[s.step,s.step];
  openForm(ask(t(w[0],w[1]),`steps/${s.step}`,state==="DONE"?t("Confirm","Confirmer"):state==="OPEN"?t("Open again","Rouvrir"):t("Not needed","Sans objet"),v=>({state,note:v.note||null}),
   {label:clinical?t("Who took over the open clinical work, and what","Qui a repris le travail clinique en cours, et lequel"):t("Note","Note"),req:clinical||state!=="DONE"}));
 };
 const problem=c.access.state==="NOT_CLOSED_YET"||c.access.state==="ASKING_AGAIN"?accessProblem(c.access.lastError):null;
 const stepWords=(s:LeavingStep):[string,"ok"|"warn"|"rou"]=>s.state==="DONE"?[t("Done","Fait"),"ok"]:s.state==="NOT_NEEDED"?[t("Not needed","Sans objet"),"rou"]:[t("To do","À faire"),s.required?"warn":"rou"];
 return <div className="cx">
  <DwHead title={nameOf(c)} sub={`${jobTitle(c.positionTitle,lang)} · ${departmentName(c.department,lang)} · ${c.signInId??c.staffNumber}`} icon={UserMinus} acts={<Btn label={t("People leaving","Départs du personnel")} href={leavingListPath}/>}/>
  {error&&<DwNote tone="urg">{error}</DwNote>}
  {c.access.state==="NOT_CLOSED_YET"&&<DwNote tone="urg"><b>{t("Access not closed yet.","Accès pas encore fermé.")}</b> {problem?t(problem[0],problem[1]):t("The sign-in service has not answered yet.","Le service de connexion n’a pas encore répondu.")}</DwNote>}
  {c.access.state==="ASKING_AGAIN"&&problem&&<DwNote tone="warn">{t(problem[0],problem[1])}</DwNote>}
  <DwCard title={t("Leaving","Départ")} extra={<StatusPill status={c.status}/>}>
   <DwKv rows={[[t("Reason","Motif"),`${reasonWord(c.reasonKind,fr)} · ${c.reason}`],[t("Last working day","Dernier jour de travail"),fmtDate(c.lastDay,lang)],[t("Recorded","Enregistré"),moment(c.recordedAt)],
    [t("Approval","Approbation"),c.secondPersonRequired?t("A second person approves","Une seconde personne approuve"):t("One person is enough here","Une seule personne suffit ici")],
    [t("Sign-in","Connexion"),<span key="a"><AccessPill access={c.access}/> {c.access.state==="CLOSES_LATER"?`${t("closes","ferme le")} ${moment(c.accessEndsAt)}`:c.access.confirmedAt?moment(c.access.confirmedAt):""}{c.access.result==="NO_SIGN_IN"?` · ${t("this person had no sign-in","cette personne n’avait pas de connexion")}`:""}</span>],
    ...(c.urgentAt?[[t("Urgent removal","Retrait urgent"),`${moment(c.urgentAt)} · ${c.urgentReason??""}`] as [string,string]]:[]),...(c.cancelReason?[[t("Cancelled because","Annulé car"),c.cancelReason] as [string,string]]:[]),
    [t("Final pay","Solde de tout compte"),c.finalPayStatus?t("Prepared by payroll","Préparé par la paie"):t("Not prepared by payroll yet","Pas encore préparé par la paie")]]}/>
   <Row>
    {c.can.decide&&<><Btn kind="p" label={t("Approve","Approuver")} icon={Check} onClick={()=>openForm(ask(t("Approve the leaving","Approuver le départ"),"decision",t("Approve","Approuver"),v=>({approve:true,note:v.note||null}),{label:t("Note","Note"),req:false,intro:nameOf(c)}))}/>
     <Btn label={t("Refuse","Refuser")} icon={X} onClick={()=>openForm(ask(t("Refuse the leaving","Refuser le départ"),"decision",t("Refuse","Refuser"),v=>({approve:false,note:v.note})))}/></>}
    {c.can.urgent&&<Btn label={t("Take the access away now","Retirer l’accès maintenant")} icon={Siren} onClick={()=>openForm(ask(t("Take the access away now","Retirer l’accès maintenant"),"urgent",t("Take away now","Retirer maintenant"),v=>({reason:v.note}),
     {intro:t("No new sign-in is possible, and open sessions end within 15 minutes, whatever steps remain.","Aucune nouvelle connexion n’est possible et les sessions ouvertes se terminent dans les 15 minutes, quelles que soient les étapes restantes.")}))}/>}
    {c.can.cancel&&<Btn label={t("The person stays","La personne reste")} icon={Ban} onClick={()=>openForm(ask(t("Cancel the leaving","Annuler le départ"),"cancel",t("Cancel the leaving","Annuler le départ"),v=>({reason:v.note})))}/>}
    {c.can.askAccessAgain&&c.access.state!=="ASKED_AGAIN"&&<Btn label={t("Ask for access again","Demander à nouveau l’accès")} icon={KeyRound} disabled={busy} onClick={()=>void now("ask-access-again",t("Asked. A second person approves it in Administration.","Demandé. Une seconde personne l’approuve dans l’Administration."))}/>}
    {c.can.complete&&<Btn kind="p" label={t("Complete the leaving","Clore le départ")} icon={CircleCheck} disabled={busy} onClick={()=>void now("complete",t("The leaving is complete.","Le départ est clos."))}/>}
   </Row>
  </DwCard>
  <DwCard title={t("Steps","Étapes")}>
   <DwTable label={t("Steps","Étapes")} cols={[t("Step","Étape"),t("Status","Statut"),t("Confirmed by","Confirmé par"),t("Note","Note"),""]} keys={c.steps.map(s=>s.step)} rows={c.steps.map(s=>{
    const w=LEAVING_STEPS[s.step]??[s.step,s.step],x=stepWords(s);
    return [<span key="n"><b>{t(w[0],w[1])}</b><small>{s.required?t("Required","Obligatoire"):t("Optional","Facultatif")}</small></span>,<DwPill key="s" tone={x[1]}>{x[0]}</DwPill>,
     s.confirmedAt?<span key="c">{s.confirmedByName??t("Name not on file","Nom non enregistré")}<small>{moment(s.confirmedAt)}</small></span>:"—",s.note??"—",
     c.can.confirmSteps?<span key="b" className="cx-row">{s.state==="OPEN"?<><Btn label={t("Confirm","Confirmer")} icon={Check} onClick={()=>stepForm(s,"DONE")}/><Btn label={t("Not needed","Sans objet")} onClick={()=>stepForm(s,"NOT_NEEDED")}/></>:<Btn label={t("Open again","Rouvrir")} onClick={()=>stepForm(s,"OPEN")}/>}</span>:""];})}/>
   {c.leads.length>0&&<DwNote tone="warn">{c.leads.map(l=>`${l.post==="HEAD"?t("Head of","Chef de service :"):t("Assistant head of","Adjoint du chef de service :")} ${departmentName(l.department,lang)}`).join(" · ")}. {t("Name somebody else for this role and tell the director.","Nommez une autre personne à ce rôle et informez le directeur.")}</DwNote>}
  </DwCard>
  <OpenWorkCard c={c} moment={moment} record={w=>openForm({title:t("Record the open work","Enregistrer le travail en cours"),intro:`${nameOf(c)} · ${w.blocking} ${t("open item(s) that stop the care of a patient","élément(s) en cours bloquant les soins d’un patient")}`,icon:ClipboardList,ok:t("Record","Enregistrer"),
   fields:[{k:"successor",label:t("Who takes the work over","Qui reprend le travail"),type:"staff",req:w.blocking>0&&c.clinicalWork.rule==="BLOCK",hint:t("A member of staff, never the person who leaves.","Un membre du personnel, jamais la personne qui part.")},
    {k:"note",label:t("Note","Note"),type:"area",max:500}],
   run:(v,key)=>send<LeavingCase>(`${base}/open-work`,{groups:w.groups.map(g=>({key:g.key,count:g.count})),successorStaffId:v.successor||null,note:v.note||null},key,fr),onDone:again,said:()=>t("Recorded.","Enregistré.")})}/>
  <DwCard title={t("Shifts after the last day","Gardes après le dernier jour")}>
   {c.shiftsAfter.length===0?<DwEmpty>{t("No shift after the last day.","Aucune garde après le dernier jour.")}</DwEmpty>:<>
    <DwTable label={t("Shifts after the last day","Gardes après le dernier jour")} cols={[t("Starts","Début"),t("Ends","Fin"),t("Shift","Garde"),t("Department","Service")]} keys={c.shiftsAfter.map((s,i)=>s.startsAt+i)} rows={c.shiftsAfter.map(s=>[moment(s.startsAt),moment(s.endsAt),s.shiftCode,s.department])}/>
    {c.can.vacateShifts&&<Row><Btn label={t("Mark these shifts vacant","Marquer ces gardes vacantes")} icon={UserMinus} disabled={busy} onClick={()=>void now("vacate-shifts",t("The shifts are vacant. The head of department sees the gaps.","Les gardes sont vacantes. Le chef de service voit les postes à pourvoir."))}/></Row>}</>}
  </DwCard></div>;
}
