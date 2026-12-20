"use client";
/**
 * Consultations as drawn (2-doctor.html, menu "Consultations", 13 Dec 2026): head card with "Attend next patient", the four count tiles,
 * In progress / Waiting / Signed today, the "Open consultations" list with Continue, the other consultation screens, and the three charts.
 * Shown by the clinical workspace (M05-S01) when no patient is open; the chart itself is unchanged.
 *
 * Reads: the clinician's own consultations in progress (passed in, the workspace already reads them) and the consultation queue (the same
 * read as the doctor's queue). Signed today comes from the M05 signature worklist (scope=signed-today). How far each consultation has got, why it paused, the diagnoses of the month and the week's
 * consultations have no read yet: their drawn place says so in one line.
 */
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {ArrowRight,BarChart3,CalendarDays,Clock,Eye,Hash,History,Hourglass,ListTree,MousePointerClick,PauseCircle,Stethoscope,User,UserCheck,Users} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {PatientTaskLink} from "./PatientTaskLink";
import {QUEUE_API} from "../../lib/consultation/queue-client";
import {parseQueue,type QueueTicket} from "../../lib/dashboards/doctor.mjs";
import {rowFacts,waitPhrase} from "../../lib/consultation/queue-row-words.mjs";
import type {OwnConsultation} from "../../lib/consultation/queue-commands.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,DrawnTools,ThIcon,drawn} from "../dashboards/doctor/DrawnPage";
import {Dw2Page} from "../dashboards/doctor/Dw2Page";
import {CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore,minutesSince,useJsonRead} from "../dashboards/doctor/DrawnMore";
import type {OwnPhase} from "./OwnConsultations";

type Lang="en"|"fr";
/** Today's signed notes (M05 signature worklist, scope=signed-today), through the web proxy. */
const SIGNED_API="/api/clinical/notes/signed-today?size=100";
const AWAITING_API="/api/clinical/notes/awaiting-signature?size=100";
/** Encounters with a note waiting for the signed-in clinician's signature. */
export function parseAwaitingEncounters(body:unknown):string[]|null{
 const items=(body as {items?:unknown})?.items;
 return Array.isArray(items)?items.map(r=>String((r as {encounterId?:unknown})?.encounterId??"").toLowerCase()).filter(v=>UUID.test(v)):null;
}
const SUMMARY_API="/api/clinical/consultations/summary";
type Summary={diagnoses:{key:string;label:string;value:number}[];week:{day:string;value:number}[]};
export function parseSummary(body:unknown):Summary|null{
 const b=body as {diagnosesThisMonth?:unknown;consultationsThisWeek?:unknown}|null;
 if(!b||!Array.isArray(b.diagnosesThisMonth)||!Array.isArray(b.consultationsThisWeek))return null;
 const num=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?v:null;
 const diagnoses=(b.diagnosesThisMonth as Record<string,unknown>[]).filter(r=>r&&num(r.count)!==null&&typeof r.code==="string").map(r=>({key:String(r.codeSystem)+":"+String(r.code),label:(typeof r.display==="string"&&r.display?r.display+" · ":"")+String(r.code),value:num(r.count)!}));
 const week=(b.consultationsThisWeek as Record<string,unknown>[]).filter(r=>r&&num(r.count)!==null&&typeof r.day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(r.day as string)).map(r=>({day:String(r.day),value:num(r.count)!}));
 return week.length===7?{diagnoses,week}:null;
}
type SignedNote={patientId:string;encounterId:string;noteId:string;signedAt:string};
export function parseSigned(body:unknown):SignedNote[]|null{
 const items=(body as {items?:unknown})?.items;
 if(!Array.isArray(items))return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object").map(r=>({patientId:String(r.patientId??""),encounterId:String(r.encounterId??""),noteId:String(r.noteId??""),signedAt:String(r.signedAt??"")})).filter(r=>UUID.test(r.patientId)&&UUID.test(r.noteId)&&Number.isFinite(Date.parse(r.signedAt)));
}
type Tab="progress"|"waiting"|"signed";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_HISTORY=30;
type Visits={count:number;last:string|null};
/** How many visits each patient has, from the same bed-service read the chart's Visits tab uses (one read per patient). A patient whose read
 *  failed or was refused is "failed": the row says so and never shows 0. */
function useVisitCounts(ids:readonly string[]):Record<string,Visits|"failed"|undefined>{
 const key=ids.join(",");
 const [out,setOut]=useState<Record<string,Visits|"failed"|undefined>>({});
 useEffect(()=>{
  let live=true;
  const wanted=key?key.split(","):[];
  void Promise.all(wanted.map(async id=>{
   const r=await bff<{items?:unknown}>("beds","GET","encounter-worklist-patient/"+id);
   const items=r.ok&&Array.isArray(r.data?.items)?(r.data.items as Record<string,unknown>[]).filter(x=>x&&typeof x==="object"&&String(x.patientId??"").toLowerCase()===id):null;
   const last=items?items.map(x=>String(x.startedAt??x.updatedAt??"")).filter(v=>Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]??null:null;
   return [id,items?{count:items.length,last}:"failed"] as const;
  })).then(entries=>{if(live)setOut(Object.fromEntries(entries));});
  return()=>{live=false;};
 },[key]);
 return out;
}
const TEXT={
 en:{title:"Consultations",line:"Carry on where you stopped, or take the next patient.",attend:"Consult next patient",strip:"Consultations today",
  history:"Consultation history by patient",historySearch:"Search patient",historyShowing:"Showing {a}–{b} of {n}",consultations:"Consultations",last:"Last",seeAll:"See all",
  noHistory:"No patient to list yet: patients you are seeing or who are waiting appear here.",historyFailed:"Not read",historyNote:"Each count is every visit the hospital holds for that patient.",
  inProgress:"In progress",waiting:"Waiting",signed:"Signed today",longest:"Longest wait",noCount:"No count yet",tabs:"Consultation lists",
  open:"Open consultations",waitingList:"Waiting to be seen",signedList:"Signed today",diagnosisCol:"Diagnosis",signedAt:"Signed at",stateCol:"State",patient:"Patient",howFar:"How far",whyPaused:"Why paused",since:"Since",
  action:"Action",continue:"Continue",waited:"Waiting",queue:"Patient queue",noneProgress:"You have no consultation in progress.",noneWaiting:"Nobody is waiting.",
  progressNotYet:"The note state could not be read, so \"How far\" shows triage only.",pTriaged:"Triaged",pNotTriaged:"Not triaged",pNoteReady:"Note ready to sign",pNoteSigned:"Note signed",signedNotYet:"No list of today's signed consultations is connected yet.",noneSigned:"You have signed nothing today.",signedFailed:"Today's signed notes could not be read. This does not mean there are none.",signedDenied:"Your role cannot read signed notes.",signedState:"Signed",open2:"Open",diagnosisNotHere:"The diagnosis is on the consultation record.",
  failedOwn:"Your consultations in progress could not be read. This does not mean you have none.",reading:"Reading…",
  queueFailed:"The queue could not be read. This does not mean nobody is waiting.",queueDenied:"Your role cannot read the consultation queue.",
  other:"Other consultations screens",charts:"Consultation charts",today:"Today's consultations",diagnoses:"Diagnoses this month (%)",week:"Consultations this week",
  diagnosesNotYet:"This month's diagnoses could not be read.",weekNotYet:"This week's consultations could not be read.",noDiagnoses:"You have recorded no diagnosis this month.",
  todayNotYet:"No consultation count is connected yet.",point:"Consultation point"},
 fr:{title:"Consultations",line:"Reprenez là où vous vous êtes arrêté, ou prenez le patient suivant.",attend:"Consulter le patient suivant",strip:"Consultations du jour",
  history:"Historique des consultations par patient",historySearch:"Rechercher un patient",historyShowing:"Affichage de {a} à {b} sur {n}",consultations:"Consultations",last:"Dernière",seeAll:"Tout voir",
  noHistory:"Aucun patient à lister pour l’instant : les patients que vous voyez ou qui attendent apparaissent ici.",historyFailed:"Non lu",historyNote:"Chaque nombre est le total des visites que l’hôpital détient pour ce patient.",
  inProgress:"En cours",waiting:"En attente",signed:"Signées aujourd’hui",longest:"Attente la plus longue",noCount:"Pas encore de chiffre",tabs:"Listes de consultations",
  open:"Consultations ouvertes",waitingList:"En attente d’être vus",signedList:"Signées aujourd’hui",diagnosisCol:"Diagnostic",signedAt:"Signée à",stateCol:"État",patient:"Patient",howFar:"Avancement",whyPaused:"Motif de la pause",since:"Depuis",
  action:"Action",continue:"Continuer",waited:"Attente",queue:"File des patients",noneProgress:"Vous n’avez aucune consultation en cours.",noneWaiting:"Personne n’attend.",
  progressNotYet:"L’état de la note n’a pas pu être lu : « Avancement » ne montre que le triage.",pTriaged:"Trié",pNotTriaged:"Non trié",pNoteReady:"Note prête à signer",pNoteSigned:"Note signée",signedNotYet:"Aucune liste des consultations signées aujourd’hui n’est encore reliée.",noneSigned:"Vous n’avez rien signé aujourd’hui.",signedFailed:"Les notes signées aujourd’hui n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a pas.",signedDenied:"Votre rôle ne peut pas lire les notes signées.",signedState:"Signée",open2:"Ouvrir",diagnosisNotHere:"Le diagnostic figure dans le dossier de la consultation.",
  failedOwn:"Vos consultations en cours n’ont pas pu être lues. Cela ne signifie pas que vous n’en avez aucune.",reading:"Lecture…",
  queueFailed:"La file n’a pas pu être lue. Cela ne signifie pas que personne n’attend.",queueDenied:"Votre rôle ne peut pas lire la file de consultation.",
  other:"Autres écrans des consultations",charts:"Graphiques des consultations",today:"Consultations du jour",diagnoses:"Diagnostics du mois (%)",week:"Consultations de la semaine",
  diagnosesNotYet:"Les diagnostics du mois n’ont pas pu être lus.",weekNotYet:"Les consultations de la semaine n’ont pas pu être lues.",noDiagnoses:"Vous n’avez enregistré aucun diagnostic ce mois-ci.",
  todayNotYet:"Aucun décompte des consultations n’est encore relié.",point:"Point de consultation"},
} as const;
/** The consultations menu's other pages, in the drawn order; each shows only when the signed-in menu can open it. */
export const CONSULTATION_SCREENS=Object.freeze(["M04-S02","M05-S02","M05-S04","M05-S05","M05-S03","M06-S01","M06-S02","M06-S03","M06-S04","M07-S01","M07-S02","M07-S03","M17-S01","M17-S02","M17-S03","M17-S04"]);

/** The drawn groups of the former "More screens" list (2-doctor.html mc-more); since 18 Dec 2026 shown in the patient record (PatientRecord.tsx). */
export const CONSULTATION_GROUPS=Object.freeze([
 {en:"Notes and visits",fr:"Notes et visites",ids:["M04-S02","M05-S02","M05-S04","M05-S05"]},
 {en:"Specialty care",fr:"Soins spécialisés",ids:["M17-S01","M17-S02","M17-S03","M17-S04"]},
 {en:"Diagnoses, vital signs and allergies",fr:"Diagnostics, constantes et allergies",ids:["M05-S03","M06-S01","M06-S02","M06-S03","M06-S04","M07-S01","M07-S02","M07-S03"]},
]);

export function ConsultationsPage({lang,own,ownPhase,onResume,onRetryOwn,queueHref,now=Date.now()}:{lang:Lang;own:OwnConsultation[]|null;ownPhase:OwnPhase;onResume:(e:OwnConsultation)=>void;onRetryOwn?:()=>void;queueHref:string;now?:number}){
 useFacilityProfile();
 const t=TEXT[lang];
 const queue=useJsonRead<QueueTicket[]>(QUEUE_API,parseQueue);
 const signed=useJsonRead<SignedNote[]>(SIGNED_API,parseSigned);
 const signedRows=signed.data??[];
 const summary=useJsonRead<Summary>(SUMMARY_API,parseSummary);
 const awaiting=useJsonRead<string[]>(AWAITING_API,parseAwaitingEncounters);
 const progressOf=(e:OwnConsultation)=>{const enc=e.encounterId.toLowerCase();
  if(signed.phase==="ready"&&signedRows.some(n=>n.encounterId.toLowerCase()===enc))return t.pNoteSigned;
  if(awaiting.phase==="ready"&&(awaiting.data??[]).includes(enc))return t.pNoteReady;
  return e.hasTriage?t.pTriaged:t.pNotTriaged;};
 const waiting=useMemo(()=>(queue.data??[]).filter(r=>r.state==="WAITING"||r.state==="CALLED"),[queue.data]);
 const mine=own??[];
 const who=usePatientIdentities([...mine.map(e=>e.patientId),...waiting.map(e=>e.patientId),...signedRows.map(e=>e.patientId)]);
 const [tab,setTab]=useState<Tab>("progress");
 const [hq,setHq]=useState("");
 const historyIds=useMemo(()=>[...new Set([...mine.map(e=>e.patientId),...waiting.map(e=>e.patientId)].filter(id=>UUID.test(id)).map(id=>id.toLowerCase()))].slice(0,MAX_HISTORY),[mine,waiting]);
 const visits=useVisitCounts(historyIds);
 const historyRows=historyIds.filter(id=>{const n=patientLabel(who[id],lang).toLocaleLowerCase(lang);return !hq.trim()||n.includes(hq.trim().toLocaleLowerCase(lang));});
 const longest=waiting.reduce<number|null>((m,r)=>{const w=minutesSince(r.queuedAt,now);return w===null?m:m===null?w:Math.max(m,w);},null);
 const queueReady=queue.phase==="ready",ownReady=ownPhase==="ready";
 const count=(ok:boolean,n:number)=>ok?n:<span className={drawn.notYet}>{t.noCount}</span>;
 const person=(id:string)=>{const w=who[id];return <span className={drawnMore.who}><span>{patientLabel(w?{...w,age:null}:undefined,lang)}</span>
  {w&&!w.loading&&<small>{rowFacts({administrativeSex:w.sex??null,ageYears:w.age},lang)}</small>}</span>;};
 const queueState=queue.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:queue.phase==="denied"||queue.phase==="off"?<NotConnected>{t.queueDenied}</NotConnected>
  :queue.phase!=="ready"?<StateMessage kind="unavailable" message={t.queueFailed}/>:null;
 return <Dw2Page data-drawn-consultations="">
  <DrawnHead icon={Stethoscope} title={t.title} line={t.line} id="consultations-title"
   actions={<Link className={"button-primary "+drawn.headAction} href={queueHref} prefetch={false}><Stethoscope aria-hidden="true"/>{t.attend}</Link>}/>
  <DrawnStrip label={t.strip} tiles={[
   {key:"progress",icon:Stethoscope,label:t.inProgress,value:count(ownReady,mine.length)},
   {key:"waiting",icon:Users,label:t.waiting,value:count(queueReady,waiting.length)},
   {key:"signed",icon:UserCheck,label:t.signed,value:count(signed.phase==="ready",signedRows.length)},
   {key:"longest",icon:Hourglass,label:t.longest,value:queueReady&&longest!==null?waitPhrase(longest,lang):queueReady?"—":count(false,0)},
  ]}/>
  <DrawnTabs idPrefix="cons" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"progress",label:t.inProgress,icon:Stethoscope,count:ownReady?mine.length:undefined},
   {key:"waiting",label:t.waiting,icon:Users,count:queueReady?waiting.length:undefined},
   {key:"signed",label:t.signed,icon:UserCheck,count:signed.phase==="ready"?signedRows.length:undefined},
  ]}/>
  <div id={"cons-panel-"+tab} role="tabpanel" aria-labelledby={"cons-tab-"+tab}>
   {tab==="progress"&&<DrawnCard icon={Stethoscope} title={t.open} titleId="cons-open-h">
    {ownPhase==="reading"?<StateMessage kind="loading" message={t.reading}/>:ownPhase==="failed"?<StateMessage kind="unavailable" message={t.failedOwn} onRetry={onRetryOwn} lang={lang}/>
    :!mine.length?<p className={drawnMore.none}>{t.noneProgress}</p>:<>
     <div className="list-rows-wrap" data-own-consultations=""><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.open}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ListTree}/>{t.howFar}</th><th scope="col"><ThIcon icon={PauseCircle}/>{t.whyPaused}</th>
       <th scope="col"><ThIcon icon={Clock}/>{t.since}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{mine.map((e,i)=>{const point=lang==="fr"?e.pointNameFr:e.pointNameEn,name=patientLabel(who[e.patientId],lang);return <tr key={e.entryId}>
       <td data-primary="" data-label={t.patient}>{person(e.patientId)}</td>
       <td data-label={t.howFar}>{progressOf(e)}</td>
       <td data-label={t.whyPaused}>{point?<span className={drawnMore.who}><small>{t.point}</small><span>{point}</span></span>:"—"}</td>
       <td data-time="" data-label={t.since}>{e.startedAt?showTime(e.startedAt):"—"}</td>
       <td data-action=""><button type="button" className={(i===0?"button-primary ":"button-open ")+drawn.rowAction} aria-label={t.continue+": "+name} onClick={()=>onResume(e)}><ArrowRight aria-hidden="true"/>{t.continue}</button></td>
      </tr>;})}</tbody>
     </table></div>
     {(signed.phase!=="ready"||awaiting.phase!=="ready")&&<NotConnected>{t.progressNotYet}</NotConnected>}
    </>}
   </DrawnCard>}
   {tab==="waiting"&&<DrawnCard icon={Users} title={t.waitingList} titleId="cons-wait-h">
    {queueState??(!waiting.length?<p className={drawnMore.none}>{t.noneWaiting}</p>:
     <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.waitingList}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={Hourglass}/>{t.waited}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{waiting.map(e=>{const w=minutesSince(e.queuedAt,now);return <tr key={e.entryId}>
       <td data-primary="" data-label={t.patient}>{person(e.patientId)}</td>
       <td data-label={t.waited}>{w===null?"—":waitPhrase(w,lang)}</td>
       <td data-action=""><Link className={"button-open "+drawn.rowAction} href={queueHref} prefetch={false}><Users aria-hidden="true"/>{t.queue}</Link></td>
      </tr>;})}</tbody>
     </table></div>)}
   </DrawnCard>}
   {tab==="signed"&&<DrawnCard icon={UserCheck} title={t.signedList} titleId="cons-signed-h">
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}><caption className="visually-hidden">{t.signedList}</caption>
     <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ListTree}/>{t.diagnosisCol}</th><th scope="col"><ThIcon icon={Clock}/>{t.signedAt}</th><th scope="col"><ThIcon icon={UserCheck}/>{t.stateCol}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody>{signedRows.map(e=>{const name=patientLabel(who[e.patientId],lang);return <tr key={e.noteId}>
      <td data-primary="" data-label={t.patient}>{person(e.patientId)}</td>
      <td data-label={t.diagnosisCol}>—</td>
      <td data-time="" data-label={t.signedAt}>{showTime(e.signedAt)}</td>
      <td data-label={t.stateCol}>{t.signedState}</td>
      <td data-action=""><PatientTaskLink screen="M05-S01" patient={e.patientId} className={"button-open "+drawn.rowAction} aria-label={t.open2+": "+name}><Eye aria-hidden="true"/>{t.open2}</PatientTaskLink></td>
     </tr>;})}</tbody></table></div>
    {signed.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:signed.phase==="denied"||signed.phase==="off"?<NotConnected>{t.signedDenied}</NotConnected>
     :signed.phase!=="ready"?<StateMessage kind="unavailable" message={t.signedFailed}/>:!signedRows.length?<p className={drawnMore.none}>{t.noneSigned}</p>:<p className={drawnMore.none}>{t.diagnosisNotHere}</p>}
   </DrawnCard>}
  </div>
  <DrawnCard icon={History} title={t.history+(historyIds.length?" ("+historyIds.length+")":"")} titleId="cons-history-h" data-consultation-history="">
   <DrawnTools query={hq} onQuery={setHq} searchLabel={t.historySearch} showing={t.historyShowing.replace("{a}",String(historyRows.length?1:0)).replace("{b}",String(historyRows.length)).replace("{n}",String(historyIds.length))}/>
   {!historyIds.length?<p className={drawnMore.none}>{t.noHistory}</p>:
   <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
    <caption className="visually-hidden">{t.history}</caption>
    <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={Hash}/>{t.consultations}</th><th scope="col"><ThIcon icon={Clock}/>{t.last}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
    <tbody>{historyRows.map(id=>{const v=visits[id],name=patientLabel(who[id],lang);return <tr key={id}>
     <td data-primary="" data-label={t.patient}>{person(id)}</td>
     <td data-label={t.consultations}>{v===undefined?t.reading:v==="failed"?t.historyFailed:v.count}</td>
     <td data-label={t.last}>{v&&v!=="failed"&&v.last?showTime(v.last):"—"}</td>
     <td data-action=""><PatientTaskLink screen="M05-S01" patient={id} className={"button-open "+drawn.rowAction} aria-label={t.seeAll+": "+name}><Eye aria-hidden="true"/>{t.seeAll}</PatientTaskLink></td>
    </tr>;})}</tbody>
   </table></div>}
   {historyIds.length>0&&<p className={drawnMore.none}>{t.historyNote}</p>}
  </DrawnCard>
  {/* 18 Dec 2026 (owner): every screen of the former "More screens" list is for one patient, so it opens from the patient record
      (PatientRecord.tsx, Summary tab, "More for this patient") with that patient handed over; none is left here. */}
  <DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.today} data-chart="today">
    {ownReady&&queueReady?<CountRows label={t.today} rows={[{key:"open",label:t.inProgress,value:mine.length,tone:"blue"},{key:"waiting",label:t.waiting,value:waiting.length,tone:"grey"},...(signed.phase==="ready"?[{key:"signed",label:t.signed,value:signedRows.length,tone:"green" as const}]:[])]}/>:null}
    {signed.phase!=="ready"&&<NotConnected>{t.signedNotYet}</NotConnected>}
   </DrawnChart>
   <DrawnChart icon={BarChart3} title={t.diagnoses} data-chart="diagnoses">{summary.phase==="ready"&&summary.data?(summary.data.diagnoses.length?<CountRows label={t.diagnoses} rows={summary.data.diagnoses}/>:<p className={drawnMore.none}>{t.noDiagnoses}</p>):summary.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:<NotConnected>{t.diagnosesNotYet}</NotConnected>}</DrawnChart>
   <DrawnChart icon={CalendarDays} title={t.week} data-chart="week">{summary.phase==="ready"&&summary.data?<CountRows label={t.week} rows={summary.data.week.map(d=>({key:d.day,label:new Date(d.day+"T12:00:00Z").toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"short",day:"numeric",timeZone:"UTC"}),value:d.value}))}/>:summary.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:<NotConnected>{t.weekNotYet}</NotConnected>}</DrawnChart>
  </DrawnCharts>
 </Dw2Page>;
}
export default ConsultationsPage;
