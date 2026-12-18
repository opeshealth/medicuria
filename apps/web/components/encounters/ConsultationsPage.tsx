"use client";
/**
 * Consultations as drawn (2-doctor.html, menu "Consultations", 13 Dec 2026): head card with "Attend next patient", the four count tiles,
 * In progress / Waiting / Signed today, the "Open consultations" list with Continue, the other consultation screens, and the three charts.
 * Shown by the clinical workspace (M05-S01) when no patient is open; the chart itself is unchanged.
 *
 * Reads: the clinician's own consultations in progress (passed in, the workspace already reads them) and the consultation queue (the same
 * read as the doctor's queue). Signed today, how far each consultation has got, why it paused, the diagnoses of the month and the week's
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
  progressNotYet:"How far each consultation has got and why it paused are not connected yet.",signedNotYet:"No list of today's signed consultations is connected yet.",
  failedOwn:"Your consultations in progress could not be read. This does not mean you have none.",reading:"Reading…",
  queueFailed:"The queue could not be read. This does not mean nobody is waiting.",queueDenied:"Your role cannot read the consultation queue.",
  other:"Other consultations screens",charts:"Consultation charts",today:"Today's consultations",diagnoses:"Diagnoses this month (%)",week:"Consultations this week",
  diagnosesNotYet:"No count of this month's diagnoses is connected yet.",weekNotYet:"No count of this week's consultations is connected yet.",
  todayNotYet:"No consultation count is connected yet.",point:"Consultation point"},
 fr:{title:"Consultations",line:"Reprenez là où vous vous êtes arrêté, ou prenez le patient suivant.",attend:"Consulter le patient suivant",strip:"Consultations du jour",
  history:"Historique des consultations par patient",historySearch:"Rechercher un patient",historyShowing:"Affichage de {a} à {b} sur {n}",consultations:"Consultations",last:"Dernière",seeAll:"Tout voir",
  noHistory:"Aucun patient à lister pour l’instant : les patients que vous voyez ou qui attendent apparaissent ici.",historyFailed:"Non lu",historyNote:"Chaque nombre est le total des visites que l’hôpital détient pour ce patient.",
  inProgress:"En cours",waiting:"En attente",signed:"Signées aujourd’hui",longest:"Attente la plus longue",noCount:"Pas encore de chiffre",tabs:"Listes de consultations",
  open:"Consultations ouvertes",waitingList:"En attente d’être vus",signedList:"Signées aujourd’hui",diagnosisCol:"Diagnostic",signedAt:"Signée à",stateCol:"État",patient:"Patient",howFar:"Avancement",whyPaused:"Motif de la pause",since:"Depuis",
  action:"Action",continue:"Continuer",waited:"Attente",queue:"File des patients",noneProgress:"Vous n’avez aucune consultation en cours.",noneWaiting:"Personne n’attend.",
  progressNotYet:"L’avancement de chaque consultation et le motif de la pause ne sont pas encore reliés.",signedNotYet:"Aucune liste des consultations signées aujourd’hui n’est encore reliée.",
  failedOwn:"Vos consultations en cours n’ont pas pu être lues. Cela ne signifie pas que vous n’en avez aucune.",reading:"Lecture…",
  queueFailed:"La file n’a pas pu être lue. Cela ne signifie pas que personne n’attend.",queueDenied:"Votre rôle ne peut pas lire la file de consultation.",
  other:"Autres écrans des consultations",charts:"Graphiques des consultations",today:"Consultations du jour",diagnoses:"Diagnostics du mois (%)",week:"Consultations de la semaine",
  diagnosesNotYet:"Aucun décompte des diagnostics du mois n’est encore relié.",weekNotYet:"Aucun décompte des consultations de la semaine n’est encore relié.",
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

export function ConsultationsPage({lang,own,ownPhase,onResume,queueHref,now=Date.now()}:{lang:Lang;own:OwnConsultation[]|null;ownPhase:OwnPhase;onResume:(e:OwnConsultation)=>void;queueHref:string;now?:number}){
 useFacilityProfile();
 const t=TEXT[lang];
 const queue=useJsonRead<QueueTicket[]>(QUEUE_API,parseQueue);
 const waiting=useMemo(()=>(queue.data??[]).filter(r=>r.state==="WAITING"||r.state==="CALLED"),[queue.data]);
 const mine=own??[];
 const who=usePatientIdentities([...mine.map(e=>e.patientId),...waiting.map(e=>e.patientId)]);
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
   {key:"signed",icon:UserCheck,label:t.signed,value:count(false,0)},
   {key:"longest",icon:Hourglass,label:t.longest,value:queueReady&&longest!==null?waitPhrase(longest,lang):queueReady?"—":count(false,0)},
  ]}/>
  <DrawnTabs idPrefix="cons" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"progress",label:t.inProgress,icon:Stethoscope,count:ownReady?mine.length:undefined},
   {key:"waiting",label:t.waiting,icon:Users,count:queueReady?waiting.length:undefined},
   {key:"signed",label:t.signed,icon:UserCheck},
  ]}/>
  <div id={"cons-panel-"+tab} role="tabpanel" aria-labelledby={"cons-tab-"+tab}>
   {tab==="progress"&&<DrawnCard icon={Stethoscope} title={t.open} titleId="cons-open-h">
    {ownPhase==="reading"?<StateMessage kind="loading" message={t.reading}/>:ownPhase==="failed"?<StateMessage kind="unavailable" message={t.failedOwn}/>
    :!mine.length?<p className={drawnMore.none}>{t.noneProgress}</p>:<>
     <div className="list-rows-wrap" data-own-consultations=""><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.open}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ListTree}/>{t.howFar}</th><th scope="col"><ThIcon icon={PauseCircle}/>{t.whyPaused}</th>
       <th scope="col"><ThIcon icon={Clock}/>{t.since}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{mine.map((e,i)=>{const point=lang==="fr"?e.pointNameFr:e.pointNameEn,name=patientLabel(who[e.patientId],lang);return <tr key={e.entryId}>
       <td data-primary="" data-label={t.patient}>{person(e.patientId)}</td>
       <td data-label={t.howFar}>—</td>
       <td data-label={t.whyPaused}>{point?<span className={drawnMore.who}><small>{t.point}</small><span>{point}</span></span>:"—"}</td>
       <td data-time="" data-label={t.since}>{e.startedAt?showTime(e.startedAt):"—"}</td>
       <td data-action=""><button type="button" className={(i===0?"button-primary ":"button-open ")+drawn.rowAction} aria-label={t.continue+": "+name} onClick={()=>onResume(e)}><ArrowRight aria-hidden="true"/>{t.continue}</button></td>
      </tr>;})}</tbody>
     </table></div>
     <NotConnected>{t.progressNotYet}</NotConnected>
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
     <tbody/></table></div>
    <NotConnected>{t.signedNotYet}</NotConnected></DrawnCard>}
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
    {ownReady&&queueReady?<CountRows label={t.today} rows={[{key:"open",label:t.inProgress,value:mine.length,tone:"blue"},{key:"waiting",label:t.waiting,value:waiting.length,tone:"grey"}]}/>:null}
    <NotConnected>{t.signedNotYet}</NotConnected>
   </DrawnChart>
   <DrawnChart icon={BarChart3} title={t.diagnoses} data-chart="diagnoses"><NotConnected>{t.diagnosesNotYet}</NotConnected></DrawnChart>
   <DrawnChart icon={CalendarDays} title={t.week} data-chart="week"><NotConnected>{t.weekNotYet}</NotConnected></DrawnChart>
  </DrawnCharts>
 </Dw2Page>;
}
export default ConsultationsPage;
