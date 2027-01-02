"use client";
/**
 * Patients as drawn (2-doctor.html, menu "Patients", 13 Dec 2026): the page buttons above (Consent, Register patient, Health record, Emergency
 * access), the head card "Patients" with "Patient search · Find by name, MRN or phone" and the day chip, the two tabs (Patient search,
 * Patient identity profile), the "Patient search (n)" list with its search and Open record, and the two charts.
 *
 * Reads: with nothing typed, the doctor's patients of today: those in the consultation queue (/api/clinical/triage/consultation/queue) and those
 * admitted under the doctor (/api/beds/proxy/encounter-worklist-mine). With two letters or more typed, the hospital's patient search (the same
 * registry search as the bar's search). Names, sex and age come from the registry; the record number shows when the search sends one.
 *
 * role "nurse" (3-nurse.html, menu "Patients"): the same page without "Register patient" and without the charts; "Open record" stands in the
 * card head; the list shows "{n} of {t}" and pages of eight (Previous, Page x / y, Next). With nothing typed it lists the nurse's patients of
 * today: those waiting in the facility triage queue (/api/clinical/triage/facility-queue) and those in the beds assigned to the nurse this shift
 * (/api/beds/proxy/my-shift-assignments).
 */
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {SOURCES,parserFor} from "../../../../lib/dashboards/nurse.mjs";
import {BarChart3,ChevronLeft,ChevronRight,FileHeart,IdCard,PieChart,Search,ShieldCheck,Siren,User,UserPlus,UserRound,Users,CalendarDays,Activity,MousePointerClick,FolderOpen,Signature,LockOpen} from "lucide-react";
import {findPatients} from "../../../../lib/registry/find-patients";
import {matchOwn,OWN_SEARCH_WORDS} from "../../../../lib/registry/own-patients";
import {useMayRead} from "../../../../lib/app-shell/viewer-access";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import {parseQueue,type QueueTicket} from "../../../../lib/dashboards/doctor.mjs";
import {patientLabel,usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {StateMessage} from "../../kit";
import {ConsentCheckNotice} from "../../../triage/ConsentCheckNotice";
import {consentUnanswered,withConsentUnanswered} from "../../../../lib/triage/consent-unanswered.mjs";
import {DrawnCard,DrawnHead,ThIcon,drawn} from "../DrawnPage";
import {Dw2Page} from "../Dw2Page";
import {PageMore} from "../PageMore";
import {PrintRowsButton,searchedFor} from "../../../drawn-support/PrintRowsButton";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {CountRing,CountRows,DrawnChart,DrawnCharts,drawnMore,steady,useJsonRead} from "../DrawnMore";
import {AGE_BANDS,GroupTabs,Pill,ReadLines,TodayChip,usePageItems,WhoCell,ageBand,fill,sexKey,usePageLang,type Lang} from "./PageKit";
import {ConsentDrawer,EmergencyDrawer} from "../drawn/PatientActions";
import {rowFacts} from "../../../../lib/consultation/queue-row-words.mjs";
import {showDate} from "../../../../lib/facility-profile";

type Visit={patientId:string;startedAt:string|null};
type Hit={id:string;mrn:string|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parseVisits(body:unknown):Visit[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object"&&UUID.test(String((r as Record<string,unknown>).patientId))&&((r as Record<string,unknown>).stage==="ACTIVE"||(r as Record<string,unknown>).stage==="DISCHARGE_PLANNED"))
  .map(r=>({patientId:String(r.patientId).toLowerCase(),startedAt:typeof r.startedAt==="string"?r.startedAt:null}));
}
const TEXT={
 en:{title:"Patients",line:"Patient search · Find by name, MRN or phone",tabs:"Patients pages",list:"Patient search",search:"Search by name, MRN or phone",
  openRecord:"Open record",patient:"Patient",sexAge:"Sex and age",last:"Last visit",state:"State",action:"Action",active:"Active",today:"Today",
  showing:"Showing {a}–{b} of {n}",none:"None of your patients today.",noHit:"No patient found.",noOwn:"Nobody with this name or record number on your lists.",searching:"Searching…",searchFailed:"The search could not be run. Try again.",
  srcQueue:"consultation queue",srcMine:"your admitted patients",charts:"Patient charts",bySex:"My patients today by sex",byAge:"By age",female:"Female",male:"Male",notRecorded:"Not recorded",patients:"patients",
  mrn:"MRN: {m}",ofN:"{a} of {b}",prev:"Previous",next:"Next",page:"Page {p} / {n}",pages:"Pages of the list",srcTriage:"triage queue",srcBeds:"your beds this shift",searchNurse:"Search patient or MRN",consent:"Consent",emergency:"Emergency access"},
 fr:{title:"Patients",line:"Recherche de patient · Par nom, n° de dossier ou téléphone",tabs:"Pages des patients",list:"Recherche de patient",search:"Rechercher par nom, n° de dossier ou téléphone",
  openRecord:"Ouvrir le dossier",patient:"Patient",sexAge:"Sexe et âge",last:"Dernière visite",state:"État",action:"Action",active:"Actif",today:"Aujourd’hui",
  showing:"Affichage de {a} à {b} sur {n}",none:"Aucun de vos patients aujourd’hui.",noHit:"Aucun patient trouvé.",noOwn:"Personne avec ce nom ou ce n° de dossier sur vos listes.",searching:"Recherche…",searchFailed:"La recherche n’a pas pu être faite. Réessayez.",
  srcQueue:"file de consultation",srcMine:"vos patients hospitalisés",charts:"Graphiques des patients",bySex:"Mes patients du jour par sexe",byAge:"Par âge",female:"Féminin",male:"Masculin",notRecorded:"Non renseigné",patients:"patients",
  mrn:"N° de dossier : {m}",ofN:"{a} sur {b}",prev:"Précédent",next:"Suivant",page:"Page {p} / {n}",pages:"Pages de la liste",srcTriage:"file de triage",srcBeds:"vos lits de cette garde",searchNurse:"Rechercher un patient ou un n° de dossier",consent:"Consentement",emergency:"Accès d’urgence"},
} as const;
export const PATIENT_TOP=[
 {id:"M32-S02",icon:ShieldCheck,label:{en:"Consent",fr:"Consentement"}},
 {id:"M01-S02",icon:UserPlus,label:{en:"Register patient",fr:"Enregistrer un patient"}},
 {id:"care-chart",href:"/workforce/patients/care-chart",icon:FileHeart,label:{en:"Health record",fr:"Dossier de santé"}},
 {id:"G-S09",icon:Siren,label:{en:"Emergency access",fr:"Accès d’urgence"}},
] as const;
export const PATIENT_TABS=[
 {id:"M01-S01",icon:Search,label:{en:"Patient search",fr:"Recherche de patient"}},
 {id:"M01-S03",icon:IdCard,label:{en:"Patient identity profile",fr:"Profil d’identité du patient"}},
] as const;

const PAGE=8;
const parseTriage=(b:unknown)=>withConsentUnanswered(parserFor("triageQueue")(b) as {patientId:string;arrivedAt:string|null}[]|null,b);
const parseTickets=(b:unknown)=>withConsentUnanswered(parseQueue(b),b);
const parseBeds=(b:unknown)=>parserFor("myAssignments")(b) as {patientId:string}[]|null;
/** Nurse top buttons (3-nurse.html): Health record opens its page; Consent and Emergency access open the same drawn forms as the doctor's Patients page. */
const NURSE_TOP=PATIENT_TOP.filter(b=>b.id==="care-chart");
export function PatientsPage({lang:asked,role}:{lang?:Lang;role?:"nurse"}){
 const lang=usePageLang(asked),t=TEXT[lang],nurse=role==="nurse";
 const links=usePageItems(nurse?NURSE_TOP:PATIENT_TOP,lang);
 const [again,setAgain]=useState(0);
 const queue=steady(useJsonRead<QueueTicket[]>(nurse?null:QUEUE_API,parseTickets,again));
 const mine=steady(useJsonRead<Visit[]>(nurse?null:"/api/beds/proxy/encounter-worklist-mine",parseVisits,again));
 const triage=steady(useJsonRead(nurse?SOURCES.triageQueue.url:null,parseTriage,again));
 const beds=steady(useJsonRead(nurse?SOURCES.myAssignments.url:null,parseBeds,again));
 const today=useMemo(()=>{const seen=new Map<string,string|null>();
  for(const e of queue.data??[])if(!seen.has(e.patientId))seen.set(e.patientId,e.queuedAt??null);
  for(const v of mine.data??[])if(!seen.has(v.patientId))seen.set(v.patientId,v.startedAt);
  for(const e of triage.data??[])if(!seen.has(e.patientId))seen.set(e.patientId,e.arrivedAt??null);
  for(const b of beds.data??[])if(!seen.has(b.patientId))seen.set(b.patientId,null);
  return [...seen].map(([id,at])=>({id,at}));},[queue.data,mine.data,triage.data,beds.data]);
 const unchecked=consentUnanswered(nurse?triage.data:queue.data);
 const [page,setPage]=useState(1);
 const [form,setForm]=useState<null|"consent"|"emergency">(null),[said,setSaid]=useState("");
 const [query,setQuery]=useState(""),[hits,setHits]=useState<{state:"idle"|"busy"|"ready"|"failed";rows:Hit[]}>({state:"idle",rows:[]});
 const q=query.trim();
 useAutoRefresh(()=>setAgain(n=>n+1),!form&&!q);
 // A nurse whose job may not search the registry searches the list shown here (the same patients as the top search), not a refused service.
 const mayFind=useMayRead("patientSearch"),ownOnly=nurse&&!mayFind;
 useEffect(()=>{
  if(ownOnly||q.length<2){setHits({state:"idle",rows:[]});return;}
  const c=new AbortController();setHits(h=>({state:"busy",rows:h.rows}));
  const timer=setTimeout(()=>{void (async()=>{
   try{
    const found=await findPatients(q,{signal:c.signal});
    if(c.signal.aborted)return;
    setHits(found.state==="ready"||found.state==="short"?{state:"ready",rows:found.patients.map(p=>({id:p.id,mrn:null}))}:{state:"failed",rows:[]});
   }catch{if(!c.signal.aborted)setHits({state:"failed",rows:[]});}
  })();},250);
  return()=>{clearTimeout(timer);c.abort();};
 },[q,ownOnly]);
 const searching=q.length>=2;
 const who=usePatientIdentities([...today.map(x=>x.id),...hits.rows.map(h=>h.id)]);
 const ownFound=ownOnly&&searching?new Set(matchOwn(today.map(x=>({id:x.id,name:who[x.id]?.name??null,dob:null,age:null,sex:null})),q,today.length).map(p=>p.id)):null;
 const ownRows=ownFound?today.filter(x=>ownFound.has(x.id)).map(x=>({...x,mrn:null})):[];
 // Asking the registry; the answer of the own list is only as whole as its two reads, whose lines stay shown.
 const asking=searching&&!ownOnly,hint=ownOnly?OWN_SEARCH_WORDS.nurse[lang]:nurse?t.searchNurse:t.search;
 const rows:{id:string;at:string|null;mrn:string|null}[]=ownOnly&&searching?ownRows:searching?hits.rows.map(h=>({id:h.id,at:null,mrn:h.mrn})):today.map(x=>({...x,mrn:null}));

 const ready=nurse?triage.phase==="ready"||beds.phase==="ready":queue.phase==="ready"||mine.phase==="ready";
 useEffect(()=>{setPage(1);},[q]);
 const pages=nurse?Math.max(1,Math.ceil(rows.length/PAGE)):1,at=Math.min(page,pages);
 const pageRows=nurse?rows.slice((at-1)*PAGE,at*PAGE):rows;
 const sexes={female:0,male:0,none:0},ages:Record<string,number>=Object.fromEntries(AGE_BANDS.map(b=>[b,0]));
 for(const p of today){const w=who[p.id];if(!w||w.loading)continue;sexes[sexKey(w.sex)??"none"]++;const b=ageBand(w.age);if(b)ages[b]++;}
 // The forms choose from the patients the page shows (today's, or the search results), as on the doctor's page.
 const choices=rows.map(r=>({id:r.id,name:patientLabel(who[r.id]?{...who[r.id],age:null}:undefined,lang)}));
 const lastVisit=(at:string|null)=>{if(!at)return "—";try{return showDate(at,lang);}catch{return "—";}};
 return <Dw2Page data-drawn-patients="">
  {said&&<p role="status">{said}</p>}
  <DrawnHead icon={Users} title={t.title} line={t.line} id="pt-title" actions={<><TodayChip lang={lang}/><PrintRowsButton lang={lang} className={"button-secondary "+drawn.headMinor} disabled={!(asking?hits.state==="ready":ready)||!rows.length} make={()=>({title:t.title,filters:[searchedFor(query,lang)],
    warnings:asking?[]:(nurse?[[t.srcTriage,triage.phase],[t.srcBeds,beds.phase]]:[[t.srcQueue,queue.phase],[t.srcMine,mine.phase]]).filter(([,p])=>p!=="ready").map(([what])=>(lang==="fr"?"Non lu : ":"Not read: ")+what),
    cols:[t.patient,lang==="fr"?"N° de dossier":"Record number",t.sexAge,t.last],rows:rows.map(r=>{const w=who[r.id];return [{text:patientLabel(w?{...w,age:null}:undefined,lang),strong:true},r.mrn||w?.number||null,
     w&&!w.loading?rowFacts({administrativeSex:w.sex??null,ageYears:w.age,ageMonths:w.ageMonths,ageEstimated:w.ageEstimated},lang)||null:null,asking?null:lastVisit(r.at)];})})}/><PageMore lang={lang} items={nurse?[
   {key:"consent",icon:Signature,label:t.consent,onClick:()=>setForm("consent")},...links,{key:"emergency",icon:LockOpen,label:t.emergency,onClick:()=>setForm("emergency")}]:links}/></>}/>
  <GroupTabs tabs={PATIENT_TABS} current="M01-S01" lang={lang} label={t.tabs}/>
  <DrawnCard icon={Search} title={t.list+((asking?hits.state==="ready":ready)?" ("+rows.length+")":"")} titleId="pt-list-h"
   actions={<><input className={drawn.search} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={hint} aria-label={hint}/>
    {nurse&&<Link href={screenPath("M01-S03")} prefetch={false} className={"button-primary "+drawn.rowAction}><FolderOpen aria-hidden="true"/>{t.openRecord}</Link>}</>}>
   {!asking&&<ReadLines reads={nurse?[[t.srcTriage,triage.phase],[t.srcBeds,beds.phase]]:[[t.srcQueue,queue.phase],[t.srcMine,mine.phase]]} lang={lang}/>}
   {!asking&&<ConsentCheckNotice count={unchecked} lang={lang} onRetry={()=>setAgain(n=>n+1)}/>}
   {asking&&hits.state==="busy"&&<StateMessage kind="loading" message={t.searching}/>}
   {asking&&hits.state==="failed"&&<StateMessage kind="unavailable" message={t.searchFailed}/>}
   {(asking?hits.state==="ready":ready)&&(rows.length===0?!(unchecked&&!searching)&&<p className={drawnMore.none}>{searching&&ownOnly?t.noOwn:searching?t.noHit:t.none}</p>:<>
    <p className={drawn.count}>{nurse?fill(t.ofN,{a:rows.length,b:rows.length}):fill(t.showing,{a:1,b:rows.length,n:rows.length})}</p>
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.list}</caption>
     <thead><tr><th scope="col">{!nurse&&<ThIcon icon={User}/>}{t.patient}</th><th scope="col">{!nurse&&<ThIcon icon={UserRound}/>}{t.sexAge}</th><th scope="col">{!nurse&&<ThIcon icon={CalendarDays}/>}{t.last}</th>
      <th scope="col">{!nurse&&<ThIcon icon={Activity}/>}{t.state}</th><th scope="col">{!nurse&&<ThIcon icon={MousePointerClick}/>}{t.action}</th></tr></thead>
     <tbody>{pageRows.map((r,i)=>{const w=who[r.id];return <tr key={r.id}>
      <td data-primary="" data-label={t.patient}><WhoCell who={w} lang={lang} line={r.mrn?fill(t.mrn,{m:r.mrn}):""}/></td>
      <td data-label={t.sexAge}>{w&&!w.loading?rowFacts({administrativeSex:w.sex??null,ageYears:w.age,ageMonths:w.ageMonths,ageEstimated:w.ageEstimated},lang)||"—":"…"}</td>
      <td data-label={t.last}>{asking?"—":lastVisit(r.at)}</td>
      <td data-label={t.state}>{asking?"—":<Pill tone="good">{t.active}</Pill>}</td>
      <td data-action=""><PatientTaskLink screen="M01-S03" patient={r.id} className={(nurse&&i>0?"button-secondary ":"button-primary ")+drawn.rowAction}><FolderOpen aria-hidden="true"/>{t.openRecord}</PatientTaskLink></td>
     </tr>;})}</tbody>
    </table></div>
    {nurse&&pages>1&&<nav className={drawn.count} aria-label={t.pages} data-drawn-pages="">
     <button type="button" className="button-secondary" disabled={at<=1} onClick={()=>setPage(at-1)}><ChevronLeft aria-hidden="true"/>{t.prev}</button>
     <span aria-live="polite"> {fill(t.page,{p:at,n:pages})} </span>
     <button type="button" className="button-secondary" disabled={at>=pages} onClick={()=>setPage(at+1)}>{t.next}<ChevronRight aria-hidden="true"/></button></nav>}
   </>)}
  </DrawnCard>
  {form==="consent"&&<ConsentDrawer lang={lang} patients={choices} onClose={()=>setForm(null)} onDone={setSaid}/>}
  {form==="emergency"&&<EmergencyDrawer lang={lang} patients={choices} onClose={()=>setForm(null)} onDone={setSaid}/>}
  {!nurse&&ready&&today.length>0&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={PieChart} title={t.bySex} data-chart="sex"><CountRing label={t.bySex+" ("+today.length+" "+t.patients+")"} rows={[{key:"female",label:t.female,value:sexes.female,tone:"navy"},{key:"male",label:t.male,value:sexes.male,tone:"blue"},
    ...(sexes.none?[{key:"none",label:t.notRecorded,value:sexes.none,tone:"grey" as const}]:[])]}/></DrawnChart>
   <DrawnChart icon={BarChart3} title={t.byAge} data-chart="age"><CountRows label={t.byAge} rows={AGE_BANDS.map(b=>({key:b,label:b,value:ages[b]??0,tone:"blue" as const}))}/></DrawnChart>
  </DrawnCharts>}
 </Dw2Page>;
}
export default PatientsPage;
