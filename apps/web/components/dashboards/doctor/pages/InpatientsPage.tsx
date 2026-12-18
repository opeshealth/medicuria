"use client";
/**
 * Inpatients as drawn (2-doctor.html, menus "Inpatients" and "Ward & beds", 13 Dec 2026): the page buttons above (Ward round, Theatre list,
 * Death record, Admit or transfer, Discharge), the head card with "Admit a patient", the four tiles (My patients, Still to see today,
 * Discharges planned, Free beds), the My patients / Ward & beds / Discharges tabs, "Other inpatients screens" and the two charts.
 * "Ward & beds" in the menu opens the same page on its Ward & beds tab, as drawn.
 *
 * Reads: the visits this doctor is responsible for or on the care team of (/api/beds/proxy/encounter-worklist-mine), each one's bed
 * (/api/beds/proxy/placement/<visit>), the wards with their free beds (/api/beds/proxy/occupancy) and each ward's beds (/api/beds/proxy/board/<ward>).
 * The record number, the diagnosis, the latest vital signs, the patient's state, who is still to be seen today and reserved beds have no read
 * for this page yet: their drawn places say so. Day = whole days since the visit started.
 */
import {useEffect,useMemo,useState} from "react";
import {ArrowRight,BedDouble,BedSingle,BarChart3,ClipboardList,DoorOpen,FileHeart,HeartPulse,Hash,LogOut,MousePointerClick,PieChart,Scissors,Skull,User,UserCheck,Users,ArrowRightLeft,Clock,Activity} from "lucide-react";
import Link from "next/link";
import {cachedGetJson} from "../../../../lib/request-cache.mjs";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,DrawnTools,ThIcon,drawn} from "../DrawnPage";
import {CountRing,CountRows,DrawnChart,DrawnCharts,NotConnected,OtherScreens,drawnMore,useJsonRead} from "../DrawnMore";
import {NoFigure,ReadLines,TopButtons,WhoCell,fill,pageKit as k,useOpenable,usePageLang,type Lang} from "./PageKit";

type Visit={encounterId:string;patientId:string;stage:string;startedAt:string|null};
type Placement={ward:string|null;bed:string|null}|null|"unread";
type Ward={wardId:string;ward:string;name:string;free:number;occupied:number};
type Bed={bedId:string;bed:string;status:string;assignmentId:string|null;patientId:string|null;assignedAt:string|null;evs:string|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown)=>typeof v==="string"&&v?v:null;
function parseVisits(body:unknown):Visit[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object"&&UUID.test(String((r as Record<string,unknown>).encounterId))&&UUID.test(String((r as Record<string,unknown>).patientId)))
  .map(r=>({encounterId:String(r.encounterId).toLowerCase(),patientId:String(r.patientId).toLowerCase(),stage:String(r.stage??""),startedAt:str(r.startedAt)}))
  .filter(v=>v.stage==="ACTIVE"||v.stage==="DISCHARGE_PLANNED");
}
function parseWards(body:unknown):Ward[]|null{
 const wards=body&&typeof body==="object"&&Array.isArray((body as {wards?:unknown}).wards)?(body as {wards:unknown[]}).wards:null;
 if(!wards)return null;
 return wards.filter((w):w is Record<string,unknown>=>!!w&&typeof w==="object"&&typeof (w as Record<string,unknown>).wardId==="string")
  .map(w=>({wardId:String(w.wardId),ward:String(w.ward??""),name:String(w.name??w.ward??""),free:Number(w.free)||0,occupied:Number(w.occupied)||0}));
}
const TEXT={
 en:{title:"Inpatients",line:"Your admitted patients, ward rounds and discharges.",admit:"Admit a patient",top:"Inpatient pages",tiles:"Inpatients",
  mine:"My patients",toSee:"Still to see today",planned:"Discharges planned",freeBeds:"Free beds",tabs:"Inpatient lists",wardBeds:"Ward & beds",discharges:"Discharges",
  bed:"Bed",patient:"Patient",mrn:"MRN",day:"Day",diagnosis:"Diagnosis",vitals:"Latest vitals",state:"State",action:"Action",open:"Open",
  search:"Search this list",showing:"Showing {a}–{b} of {n}",none:"You have no admitted patient.",noneDischarge:"No discharge is planned for your patients.",
  bedUnknown:"Not known",noBed:"No bed",
  detailsNotYet:"The record number, diagnosis, latest vital signs and state of each patient are not connected to this list yet.",
  toSeeNotYet:"Who is still to be seen today is not connected yet.",
  occupied:"Occupied",free:"Free",reserved:"Reserved",cleaning:"Cleaning",out:"Out of service",readyFor:"Ready for a patient",beingCleaned:"Being cleaned",dayN:"Day {n}",
  reservedNotYet:"Reserved beds are not connected yet.",noWards:"No ward is open to you.",
  other:"Other inpatients screens",charts:"Inpatient charts",days:"Days in hospital",byWard:"Patients by ward",admitted:"admitted",
  srcMine:"your patients",srcWards:"wards and beds"},
 fr:{title:"Hospitalisés",line:"Vos patients hospitalisés, les tournées et les sorties.",admit:"Admettre un patient",top:"Pages de l’hospitalisation",tiles:"Hospitalisés",
  mine:"Mes patients",toSee:"Encore à voir aujourd’hui",planned:"Sorties prévues",freeBeds:"Lits libres",tabs:"Listes de l’hospitalisation",wardBeds:"Services et lits",discharges:"Sorties",
  bed:"Lit",patient:"Patient",mrn:"N° de dossier",day:"Jour",diagnosis:"Diagnostic",vitals:"Dernières constantes",state:"État",action:"Action",open:"Ouvrir",
  search:"Rechercher dans cette liste",showing:"Affichage de {a} à {b} sur {n}",none:"Vous n’avez aucun patient hospitalisé.",noneDischarge:"Aucune sortie n’est prévue pour vos patients.",
  bedUnknown:"Inconnu",noBed:"Pas de lit",
  detailsNotYet:"Le n° de dossier, le diagnostic, les dernières constantes et l’état de chaque patient ne sont pas encore reliés à cette liste.",
  toSeeNotYet:"Les patients encore à voir aujourd’hui ne sont pas encore reliés.",
  occupied:"Occupés",free:"Libres",reserved:"Réservés",cleaning:"Nettoyage",out:"Hors service",readyFor:"Prêt pour un patient",beingCleaned:"En cours de nettoyage",dayN:"Jour {n}",
  reservedNotYet:"Les lits réservés ne sont pas encore reliés.",noWards:"Aucun service ne vous est ouvert.",
  other:"Autres écrans de l’hospitalisation",charts:"Graphiques de l’hospitalisation",days:"Jours d’hospitalisation",byWard:"Patients par service",admitted:"hospitalisés",
  srcMine:"vos patients",srcWards:"services et lits"},
} as const;
/** The drawn page buttons, in the drawn order (each opens an existing page, and shows only when the person may open it). */
export const INPATIENT_TOP=[
 {id:"M04-S08",icon:BedDouble,label:{en:"Ward round",fr:"Tournée du service"}},
 {id:"M14-S01",icon:Scissors,label:{en:"Theatre list",fr:"Programme opératoire"}},
 {id:"M27-S01",icon:Skull,label:{en:"Death record",fr:"Acte de décès"}},
 {id:"M04-S05",icon:ArrowRightLeft,label:{en:"Admit or transfer",fr:"Admettre ou transférer"}},
 {id:"M04-S07",icon:LogOut,label:{en:"Discharge",fr:"Sortie"}},
] as const;
type Tab="mine"|"beds"|"discharges";
const daysSince=(at:string|null,now:number)=>{const t=Date.parse(at??"");return Number.isFinite(t)&&t<=now?Math.floor((now-t)/86400000)+1:null;};

export function InpatientsPage({lang:asked,initialTab="mine"}:{lang?:Lang;initialTab?:Tab}){
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const [now]=useState(()=>Date.now());
 const mine=useJsonRead<Visit[]>("/api/beds/proxy/encounter-worklist-mine",parseVisits);
 const occupancy=useJsonRead<Ward[]>("/api/beds/proxy/occupancy",parseWards);
 const visits=useMemo(()=>mine.data??[],[mine.data]);
 const [places,setPlaces]=useState<Record<string,Placement>>({});
 const [boards,setBoards]=useState<Record<string,Bed[]|"unread">>({});
 useEffect(()=>{const c=new AbortController();
  for(const v of visits.slice(0,40))void cachedGetJson("/api/beds/proxy/placement/"+v.encounterId,{signal:c.signal,ttlMs:25000}).then(r=>{if(c.signal.aborted)return;
   const b=r.status===200&&r.body&&typeof r.body==="object"?r.body as Record<string,unknown>:null;
   setPlaces(p=>({...p,[v.encounterId]:r.status===404?null:b?{ward:str(b.ward),bed:str(b.bed)}:"unread"}));});
  return()=>c.abort();},[visits]);
 useEffect(()=>{const c=new AbortController();
  for(const w of (occupancy.data??[]).slice(0,12))void cachedGetJson("/api/beds/proxy/board/"+encodeURIComponent(w.wardId),{signal:c.signal,ttlMs:25000}).then(r=>{if(c.signal.aborted)return;
   const list=r.status===200&&r.body&&typeof r.body==="object"&&Array.isArray((r.body as {beds?:unknown}).beds)?((r.body as {beds:Record<string,unknown>[]}).beds):null;
   setBoards(b=>({...b,[w.wardId]:list?list.map(x=>({bedId:String(x.bedId),bed:String(x.bed??""),status:String(x.status??""),assignmentId:str(x.assignmentId),patientId:str(x.patientId),assignedAt:str(x.assignedAt),
    evs:x.meta&&typeof x.meta==="object"?str((x.meta as Record<string,unknown>).evs):null})):"unread"}));});
  return()=>c.abort();},[occupancy.data]);
 const bedPatients=Object.values(boards).flatMap(b=>b==="unread"?[]:b.map(x=>x.patientId)).filter((x):x is string=>!!x&&UUID.test(x));
 const who=usePatientIdentities([...visits.map(v=>v.patientId),...bedPatients]);
 const [tab,setTab]=useState<Tab>(initialTab),[query,setQuery]=useState("");
 const ready=mine.phase==="ready";
 const planned=visits.filter(v=>v.stage==="DISCHARGE_PLANNED");
 const freeBeds=occupancy.phase==="ready"?(occupancy.data??[]).reduce((n,w)=>n+w.free,0):null;
 const where=(v:Visit)=>{const p=places[v.encounterId];return p===undefined?"…":p==="unread"?t.bedUnknown:p===null?t.noBed:[p.ward,p.bed].filter(Boolean).join(" · ");};
 const listOf=tab==="discharges"?planned:visits;
 const q=query.trim().toLocaleLowerCase();
 const shown=listOf.filter(v=>!q||[who[v.patientId]?.name??"",where(v)].some(x=>x.toLocaleLowerCase().includes(q)));
 const admitHref=open("M04-S03");
 const bedKind=(b:Bed)=>b.status==="OUT_OF_SERVICE"?"out":b.assignmentId?"occupied":b.evs==="DIRTY"||b.evs==="IN_PROGRESS"?"cleaning":"free";
 const allBeds=Object.values(boards).flatMap(b=>b==="unread"?[]:b);
 const legend={occupied:0,free:0,cleaning:0,out:0};for(const b of allBeds)legend[bedKind(b)]++;
 const byWard=new Map<string,number>();for(const v of visits){const p=places[v.encounterId];if(p&&p!=="unread"&&p.ward)byWard.set(p.ward,(byWard.get(p.ward)??0)+1);}
 const listTable=(rows:Visit[],title:string,none:string)=><DrawnCard icon={tab==="discharges"?DoorOpen:User} title={title} titleId="ip-list-h">
  <ReadLines reads={[[t.srcMine,mine.phase]]} lang={lang}/>
  {ready&&(listOf.length===0?<p className={drawnMore.none}>{none}</p>:<>
   <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:shown.length?1:0,b:shown.length,n:listOf.length})}/>
   <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
    <caption className="visually-hidden">{title}</caption>
    <thead><tr><th scope="col"><ThIcon icon={BedSingle}/>{t.bed}</th><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={Hash}/>{t.mrn}</th>
     <th scope="col"><ThIcon icon={Clock}/>{t.day}</th><th scope="col"><ThIcon icon={ClipboardList}/>{t.diagnosis}</th><th scope="col"><ThIcon icon={HeartPulse}/>{t.vitals}</th>
     <th scope="col"><ThIcon icon={Activity}/>{t.state}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
    <tbody>{rows.map(v=><tr key={v.encounterId}>
     <td data-label={t.bed}>{where(v)}</td>
     <td data-primary="" data-label={t.patient}><WhoCell who={who[v.patientId]} lang={lang}/></td>
     <td data-label={t.mrn}>—</td><td data-label={t.day}>{daysSince(v.startedAt,now)??"—"}</td><td data-label={t.diagnosis}>—</td><td data-label={t.vitals}>—</td><td data-label={t.state}>—</td>
     <td data-action=""><PatientTaskLink screen="M04-S02" patient={v.patientId} encounter={v.encounterId} className={"button-primary "+drawn.rowAction}><ArrowRight aria-hidden="true"/>{t.open}</PatientTaskLink></td>
    </tr>)}</tbody>
   </table></div>
   <NotConnected>{t.detailsNotYet}</NotConnected>
  </>)}
 </DrawnCard>;
 return <div className={drawnMore.page} data-drawn-inpatients="">
  <DrawnHead icon={BedDouble} title={t.title} line={t.line} id="ip-title" actions={admitHref&&<Link href={admitHref} prefetch={false} className={"button-primary "+drawn.headAction}><BedDouble aria-hidden="true"/>{t.admit}</Link>}/>
  <TopButtons items={INPATIENT_TOP} lang={lang} label={t.top}/>
  <DrawnStrip label={t.tiles} tiles={[
   {key:"mine",icon:Users,label:t.mine,value:ready?visits.length:<NoFigure lang={lang}/>},
   {key:"see",icon:UserCheck,label:t.toSee,value:<NoFigure lang={lang}/>},
   {key:"planned",icon:FileHeart,label:t.planned,value:ready?planned.length:<NoFigure lang={lang}/>},
   {key:"free",icon:BedSingle,label:t.freeBeds,value:freeBeds??<NoFigure lang={lang}/>},
  ]}/>
  <DrawnTabs idPrefix="ip" label={t.tabs} active={tab} onChange={v=>{setTab(v);setQuery("");}} tabs={[
   {key:"mine",label:t.mine,icon:User,count:ready?visits.length:undefined},{key:"beds",label:t.wardBeds,icon:BedDouble},{key:"discharges",label:t.discharges,icon:DoorOpen,count:ready?planned.length:undefined}]}/>
  <div id={"ip-panel-"+tab} role="tabpanel" aria-labelledby={"ip-tab-"+tab} className={drawnMore.page}>
   {tab==="mine"&&listTable(shown,t.mine,t.none)}
   {tab==="discharges"&&listTable(shown,t.discharges,t.noneDischarge)}
   {tab==="beds"&&<DrawnCard icon={BedDouble} title={t.wardBeds} titleId="ip-beds-h">
    <ReadLines reads={[[t.srcWards,occupancy.phase]]} lang={lang}/>
    {occupancy.phase==="ready"&&((occupancy.data??[]).length===0?<p className={drawnMore.none}>{t.noWards}</p>:<>
     <p className={k.legend}><span>{t.occupied}: <b>{legend.occupied}</b></span><span>{t.free}: <b>{legend.free}</b></span><span>{t.reserved}: <b>—</b></span><span>{t.cleaning}: <b>{legend.cleaning}</b></span>{legend.out>0&&<span>{t.out}: <b>{legend.out}</b></span>}</p>
     {(occupancy.data??[]).slice(0,12).map(w=>{const b=boards[w.wardId];return <section key={w.wardId} aria-label={w.name}>
      <h3 className={k.ward}>{w.name}</h3>
      {b===undefined?<p className={k.muted}>…</p>:b==="unread"?<NotConnected>{t.bedUnknown}</NotConnected>:<ul className={k.beds}>{b.map(x=>{const kind=bedKind(x);
       return <li key={x.bedId} className={k.bed} data-kind={kind}><b><BedSingle aria-hidden="true"/> {x.bed}</b><span>{t[kind]}</span>
        {kind==="occupied"&&x.patientId?<><WhoCell who={who[x.patientId]} lang={lang} line={daysSince(x.assignedAt,now)!=null?fill(t.dayN,{n:daysSince(x.assignedAt,now)!}):""}/></>
         :<small>{kind==="free"?t.readyFor:kind==="cleaning"?t.beingCleaned:t.out}</small>}</li>;})}</ul>}
     </section>;})}
     <NotConnected>{t.reservedNotYet}</NotConnected>
    </>)}
   </DrawnCard>}
  </div>
  {tab!=="beds"&&<NotConnected>{t.toSeeNotYet}</NotConnected>}
  <OtherScreens label={t.other} ids={["M04-S04","M04-S03","M04-S05"]} lang={lang}/>
  {ready&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.days} data-chart="days"><CountRows label={t.days} rows={visits.map(v=>({key:v.encounterId,label:who[v.patientId]?.name??"—",value:daysSince(v.startedAt,now)??0,tone:"blue" as const}))}/></DrawnChart>
   <DrawnChart icon={PieChart} title={t.byWard} data-chart="by-ward"><CountRing label={t.byWard+" ("+visits.length+" "+t.admitted+")"} rows={[...byWard].map(([w,n])=>({key:w,label:w,value:n}))}/></DrawnChart>
  </DrawnCharts>}
 </div>;
}
export default InpatientsPage;
