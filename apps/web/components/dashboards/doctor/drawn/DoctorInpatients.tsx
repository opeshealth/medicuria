"use client";
/**
 * Inpatients and Ward & beds, exactly as drawn (2-doctor.html, menus "Inpatients" and "Ward & beds", 13 Dec 2026): the page buttons above
 * (Ward round; Theatre list, Death record; Admit or transfer, Discharge), the head with Admit a patient, the four tiles, the tabs My patients
 * / Ward & beds / Discharges, the list (Bed, Patient, MRN, Day, Diagnosis, Latest vitals, State, Action: Open), the bed tiles per ward with
 * the four counts, "Other inpatients screens" and the two charts; the drawers: the patient's bed (Item/Detail, Ward round note, Save ward
 * round, Order or prescribe, Give a task, Transfer, Discharge, Full record), a free or reserved bed, Admit a patient, Transfer, Discharge.
 *
 * Reads (beds service, M04): the stays the doctor is responsible for (/api/beds/proxy/encounter-worklist-mine), each stay's bed
 * (/placement/<stay>), the wards and free beds (/occupancy) and each ward's beds (/board/<ward>). The drawers' commands are drawn and disabled
 * with the reason in this round; the page buttons open drawn screens not built yet and say so.
 */
import {useEffect,useMemo,useState} from "react";
import {DeathRecord,TheatreList} from "./DoctorMoreScreens";
import {ArrowRight,ArrowRightLeft,Bed,BedDouble,Bookmark,Building2,Check,ChevronRight,ClipboardCheck,ClipboardList,Clock,DoorOpen,FileBadge,HeartPulse,IdCard,ListChecks,LogOut,MousePointerClick,Pill as PillIcon,Scissors,Send,SprayCan,User,Users,UserRound} from "lucide-react";
import {cachedGetJson} from "../../../../lib/request-cache.mjs";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {showTime} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities,patientLabel} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {useJsonRead} from "../DrawnMore";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {Acts,Bars,Btn,Card,Chart,Charts,Detail,Drawer,Field,Head,Ic,Links,ListBar,More,Page,Panel,PatientWho,Pill,Ring,Table,Tabs,Tiles,Unread,cx,matches,useLang,type Lang} from "./Kit";

type Visit={encounterId:string;patientId:string;stage:string;startedAt:string|null};
type Placement={ward:string|null;bed:string|null}|null|"unread";
type Ward={wardId:string;ward:string;name:string;free:number;occupied:number};
type BedRow={bedId:string;bed:string;status:string;assignmentId:string|null;patientId:string|null;assignedAt:string|null;evs:string|null;reserved:boolean};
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
type Tab="mine"|"beds"|"discharges";
const pTasks=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]:null;};
const TEXT={
 en:{title:"Inpatients",line:"Your admitted patients, ward rounds and discharges.",admit:"Admit a patient",tiles:"Inpatients",mine:"My patients",toSee:"Still to see today",dischargesPlanned:"Discharges planned",
  freeBeds:"Free beds",tabs:"Inpatient lists",wardBeds:"Ward & beds",discharges:"Discharges",bed:"Bed",patient:"Patient",mrn:"MRN",day:"Day",diagnosis:"Diagnosis",vitals:"Latest vitals",state:"State",
  action:"Action",open:"Open",other:"Other inpatients screens",assignments:"Assignments",bedBoard:"Bed board",admission:"Admission assessment",transferCo:"Transfer coordination",
  charts:"Inpatient charts",daysIn:"Days in hospital",byWard:"Patients by ward",patients:"patients",wardRound:"Ward round",theatre:"Theatre list",death:"Death record",admitTransfer:"Admit or transfer",
  discharge:"Discharge",pageButtons:"Inpatient pages",occupied:"Occupied",free:"Free",reserved:"Reserved",cleaning:"Cleaning",readyFor:"Ready for a patient",heldFor:"Held for an admission",
  beingCleaned:"Being cleaned",what:"your patients",whatBeds:"wards and beds",planned:"Discharge planned",active:"Admitted",bedWord:"Bed {b}",nurse:"Nurse in charge",note:"Ward round note",
  notePh:"How is the patient today? What changes?",saveRound:"Save ward round",order:"Order or prescribe",task:"Give a task",transfer:"Transfer",full:"Full record",admitBed:"Admit to this bed",
  reserve:"Reserve",release:"Release the bed",needsCleaning:"Needs cleaning",reason:"Reason",ward:"Ward",request:"Request admission",toWard:"To ward",doTransfer:"Transfer",condition:"Condition",
  summary:"Summary for the patient",fuDate:"Follow-up date",sign:"Sign discharge",improved:"Improved",unchanged:"Unchanged",against:"Against advice",
  notBuilt:"Not built yet: the theatre list and the death record are other modules' pages (theatre is a gated module), not drawn for the doctor here.",tasksWhat:"your tasks",me:"Me",due:"Due",
  dueW:"Due",lateW:"Late",doneW:"Done",notWired:"Not connected yet: this drawn command is not wired to the beds service in this round.",
  noDetail:"Not connected yet: the record number, diagnosis, latest vital signs and state are not sent with the list.",bill:"Bill not cleared: the cashier is told when you sign.",unknown:"Not known",noBed:"No bed"},
 fr:{title:"Hospitalisés",line:"Vos patients hospitalisés, les tournées et les sorties.",admit:"Admettre un patient",tiles:"Hospitalisés",mine:"Mes patients",toSee:"Encore à voir aujourd’hui",dischargesPlanned:"Sorties prévues",
  freeBeds:"Lits libres",tabs:"Listes des hospitalisés",wardBeds:"Salles et lits",discharges:"Sorties",bed:"Lit",patient:"Patient",mrn:"N° de dossier",day:"Jour",diagnosis:"Diagnostic",vitals:"Dernières constantes",state:"État",
  action:"Action",open:"Ouvrir",other:"Autres écrans des hospitalisés",assignments:"Affectations",bedBoard:"Tableau des lits",admission:"Évaluation d’admission",transferCo:"Coordination des transferts",
  charts:"Graphiques des hospitalisés",daysIn:"Jours à l’hôpital",byWard:"Patients par service",patients:"patients",wardRound:"Tournée",theatre:"Programme opératoire",death:"Acte de décès",admitTransfer:"Admettre ou transférer",
  discharge:"Sortie",pageButtons:"Pages des hospitalisés",occupied:"Occupés",free:"Libres",reserved:"Réservés",cleaning:"Nettoyage",readyFor:"Prêt pour un patient",heldFor:"Gardé pour une admission",
  beingCleaned:"En nettoyage",what:"vos patients",whatBeds:"services et lits",planned:"Sortie prévue",active:"Hospitalisé",bedWord:"Lit {b}",nurse:"Infirmier responsable",note:"Note de tournée",
  notePh:"Comment va le patient aujourd’hui ? Qu’est-ce qui change ?",saveRound:"Enregistrer la tournée",order:"Prescrire ou demander",task:"Donner une tâche",transfer:"Transférer",full:"Dossier complet",admitBed:"Admettre dans ce lit",
  reserve:"Réserver",release:"Libérer le lit",needsCleaning:"À nettoyer",reason:"Motif",ward:"Service",request:"Demander l’admission",toWard:"Vers le service",doTransfer:"Transférer",condition:"État",
  summary:"Résumé pour le patient",fuDate:"Date de suivi",sign:"Signer la sortie",improved:"Amélioré",unchanged:"Inchangé",against:"Contre avis médical",
  notBuilt:"Pas encore construit : le programme opératoire et l’acte de décès sont des pages d’autres modules (le bloc est un module soumis à autorisation), non dessinées ici pour le médecin.",tasksWhat:"vos tâches",me:"Moi",due:"Échéance",
  dueW:"À faire",lateW:"En retard",doneW:"Fait",notWired:"Pas encore relié : cette commande dessinée n’est pas encore branchée sur le service des lits.",
  noDetail:"Pas encore relié : le n° de dossier, le diagnostic, les dernières constantes et l’état ne sont pas envoyés avec la liste.",bill:"Facture non réglée : la caisse est prévenue à la signature.",unknown:"Inconnu",noBed:"Pas de lit"},
} as const;
const daysSince=(at:string|null,now:number)=>{const t=Date.parse(at??"");return Number.isFinite(t)&&t<=now?Math.floor((now-t)/86400000)+1:null;};
export const INPATIENT_SCREENS:readonly GenericScreen[]=[
 {en:"Admitted patients",fr:"Patients hospitalisés",lineEn:"Your admitted patients",lineFr:"Vos patients hospitalisés",icon:Bed},
 {en:"Assignments",fr:"Affectations",lineEn:"Patients and jobs given to you, and by you",lineFr:"Les patients et les tâches qui vous sont confiés, et par vous",icon:ClipboardList,list:{actionEn:"Assign a task",actionFr:"Confier une tâche",cols:[{en:"Task",fr:"Tâche"},{en:"Patient",fr:"Patient"},{en:"From",fr:"De"},{en:"To",fr:"À"},{en:"Due",fr:"Échéance"},{en:"State",fr:"État"}]}},
 {en:"Bed board",fr:"Tableau des lits",lineEn:"Beds and who is in them",lineFr:"Les lits et qui les occupe",icon:Bed,list:{actionEn:"Open patient",actionFr:"Ouvrir le patient",cols:[{en:"Ward / bed",fr:"Service / lit"},{en:"Patient",fr:"Patient"},{en:"Since",fr:"Depuis"},{en:"State",fr:"État"}]}},
 {en:"Admission assessment",fr:"Évaluation d’admission",lineEn:"Admit a patient",lineFr:"Admettre un patient",icon:Bed,form:{submitEn:"Admit",submitFr:"Admettre",fields:[{en:"Patient",fr:"Patient"},{en:"Reason for admission",fr:"Motif d’admission",area:true},{en:"Ward",fr:"Service"},{en:"Condition on admission",fr:"État à l’admission",options:["Stable","Unstable"]},{en:"Plan",fr:"Plan",area:true}]}},
 {en:"Transfer coordination",fr:"Coordination des transferts",lineEn:"Move a patient to another ward or facility",lineFr:"Déplacer un patient vers un autre service ou établissement",icon:Send,form:{submitEn:"Request transfer",submitFr:"Demander le transfert",fields:[{en:"Patient",fr:"Patient"},{en:"From",fr:"De"},{en:"To",fr:"À"},{en:"Reason",fr:"Motif",area:true},{en:"Escort needed",fr:"Escorte nécessaire",options:["No","Yes"]}]}},
];

export function DoctorInpatients({lang:asked,initialTab="mine",initialSub=0}:{lang?:Lang;initialTab?:Tab;initialSub?:number}){
 const lang=useLang(asked),t=TEXT[lang];
 const [now]=useState(()=>Date.now());
 const mine=useJsonRead<Visit[]>("/api/beds/proxy/encounter-worklist-mine",parseVisits);
 const occupancy=useJsonRead<Ward[]>("/api/beds/proxy/occupancy",parseWards);
 const visits=useMemo(()=>mine.data??[],[mine.data]);
 const [places,setPlaces]=useState<Record<string,Placement>>({});
 const [boards,setBoards]=useState<Record<string,BedRow[]|"unread">>({});
 const [screen,setScreen]=useState<""|"theatre"|"death">("");
 useEffect(()=>{const c=new AbortController();
  for(const v of visits.slice(0,40))void cachedGetJson("/api/beds/proxy/placement/"+v.encounterId,{signal:c.signal,ttlMs:25000}).then(r=>{if(c.signal.aborted)return;
   const b=r.status===200&&r.body&&typeof r.body==="object"?r.body as Record<string,unknown>:null;
   setPlaces(p=>({...p,[v.encounterId]:r.status===404?null:b?{ward:str(b.ward),bed:str(b.bed)}:"unread"}));});
  return()=>c.abort();},[visits]);
 useEffect(()=>{const c=new AbortController();
  for(const w of (occupancy.data??[]).slice(0,12))void cachedGetJson("/api/beds/proxy/board/"+encodeURIComponent(w.wardId),{signal:c.signal,ttlMs:25000}).then(r=>{if(c.signal.aborted)return;
   const list=r.status===200&&r.body&&typeof r.body==="object"&&Array.isArray((r.body as {beds?:unknown}).beds)?((r.body as {beds:Record<string,unknown>[]}).beds):null;
   setBoards(b=>({...b,[w.wardId]:list?list.map(x=>({bedId:String(x.bedId),bed:String(x.bed??""),status:String(x.status??""),assignmentId:str(x.assignmentId),patientId:str(x.patientId),assignedAt:str(x.assignedAt),
    evs:x.meta&&typeof x.meta==="object"?str((x.meta as Record<string,unknown>).evs):null,reserved:String(x.status??"").toUpperCase()==="RESERVED"})):"unread"}));});
  return()=>c.abort();},[occupancy.data]);
 const bedPatients=Object.values(boards).flatMap(b=>b==="unread"?[]:b.map(x=>x.patientId)).filter((x):x is string=>!!x&&UUID.test(x)).map(x=>x.toLowerCase());
 const who=usePatientIdentities([...visits.map(v=>v.patientId),...bedPatients]);
 const [tab,setTab]=useState<Tab>(initialTab),[q,setQ]=useState(""),[sub,setSub]=useState(initialSub);
 const [drawer,setDrawer]=useState<{kind:"stay";v:Visit}|{kind:"bed";ward:string;b:BedRow}|{kind:"admit"}|{kind:"transfer"|"discharge";v:Visit}|null>(null);
 const ready=mine.phase==="ready";
 const planned=visits.filter(v=>v.stage==="DISCHARGE_PLANNED");
 const freeBeds=occupancy.phase==="ready"?(occupancy.data??[]).reduce((n,w)=>n+w.free,0):null;
 const where=(v:Visit)=>{const p=places[v.encounterId];return p===undefined?"…":p==="unread"?t.unknown:p===null?t.noBed:[p.ward,p.bed].filter(Boolean).join(" · ");};
 const name=(id:string)=>patientLabel(who[id]?{...who[id],age:null}:undefined,lang);
 const list=(tab==="discharges"?planned:visits).filter(v=>matches(q,name(v.patientId),where(v)));
 const kind=(b:BedRow)=>b.assignmentId?"occupied":b.reserved?"reserved":b.evs==="DIRTY"||b.evs==="IN_PROGRESS"?"cleaning":"free";
 const allBeds=Object.values(boards).flatMap(b=>b==="unread"?[]:b);
 const counts={occupied:0,free:0,reserved:0,cleaning:0};for(const b of allBeds)counts[kind(b)]++;
 const byWard=new Map<string,number>();for(const v of visits){const p=places[v.encounterId];if(p&&p!=="unread"&&p.ward)byWard.set(p.ward,(byWard.get(p.ward)??0)+1);}
 const tasksMine=useJsonRead<Record<string,unknown>[]>(sub===1?"/api/nursing/proxy/my-tasks?limit=100":null,pTasks);
 const tasksGiven=useJsonRead<Record<string,unknown>[]>(sub===1?"/api/nursing/proxy/tasks-assigned-by-me?limit=100":null,pTasks);
 const staff=useStaffDirectory();
 const taskWho=usePatientIdentities([...(tasksMine.data??[]),...(tasksGiven.data??[])].map(x=>String(x.patientId??"").toLowerCase()).filter(x=>UUID.test(x)));
 const sname=(ref:unknown)=>typeof ref==="string"?staff.find(ref)?.displayName??"—":"—";
 const taskState=(x:Record<string,unknown>)=>["PERFORMED","REVIEWED","CHECKED","VERIFIED"].includes(String(x.status??"").toUpperCase())?<Pill tone="ok">{t.doneW}</Pill>:x.overdue===true?<Pill tone="urg">{t.lateW}</Pill>:<Pill tone="warn">{t.dueW}</Pill>;
 const wired={
  1:(q:string)=>{const rows=[...(tasksMine.data??[]).map(x=>({x,mine:true})),...(tasksGiven.data??[]).map(x=>({x,mine:false}))];const pid=(x:Record<string,unknown>)=>String(x.patientId??"").toLowerCase();
   return {phase:tasksMine.phase==="ready"||tasksGiven.phase==="ready"?"ready" as const:tasksMine.phase,what:t.tasksWhat,rows:rows.filter(({x})=>matches(q,String(x.description??""),taskWho[pid(x)]?.name)).map(({x,mine})=><tr key={String(x.taskId)}>
    <td>{String(x.description??x.categoryDisplay??"—")}</td><td>{UUID.test(pid(x))?<PatientWho who={taskWho[pid(x)]} lang={lang}/>:"—"}</td>
    <td>{mine?sname(x.assignedBy):t.me}</td><td>{mine?t.me:sname(x.assignedTo)}</td><td>{typeof x.dueAt==="string"?showTime(x.dueAt):"—"}</td><td>{taskState(x)}</td>
    <td><span data-row-actions=""><Btn primary icon={ArrowRight} href={screenPath("M10-S03")}>{t.open}</Btn></span></td></tr>)};},
  2:(q:string)=>({phase:occupancy.phase,what:t.whatBeds,rows:(occupancy.data??[]).flatMap(w=>{const b=boards[w.wardId];return Array.isArray(b)?b.map(x=>({w,x})):[];})
   .filter(({w,x})=>matches(q,w.name,x.bed,x.patientId?who[x.patientId.toLowerCase()]?.name:null)).map(({w,x})=><tr key={x.bedId}>
    <td>{(w.name||w.ward)+" · "+t.bedWord.replace("{b}",x.bed)}</td><td>{x.patientId&&UUID.test(x.patientId)?<PatientWho who={who[x.patientId.toLowerCase()]} lang={lang}/>:"—"}</td>
    <td>{x.assignedAt?showTime(x.assignedAt):"—"}</td><td>{({occupied:t.occupied,free:t.free,reserved:t.reserved,cleaning:t.cleaning} as const)[kind(x)]}</td>
    <td><span data-row-actions=""><Btn primary icon={ArrowRight} onClick={()=>{setSub(0);setDrawer({kind:"bed",ward:w.name||w.ward,b:x});}}>{t.open}</Btn></span></td></tr>)}),
 };
 if(screen==="theatre")return <TheatreList lang={lang} onBack={()=>setScreen("")}/>;
 if(screen==="death")return <DeathRecord lang={lang} onBack={()=>setScreen("")}/>;
 if(sub>0)return <Page data-drawn-doctor="inpatients-other"><GenericDrawn item={{en:"Inpatients",fr:"Hospitalisés"}} icon={Bed} screens={INPATIENT_SCREENS} sub={sub} onSub={setSub} lang={lang} wired={wired}/><div className={cx.end}/></Page>;
 const BEDWORD={occupied:t.occupied,free:t.free,reserved:t.reserved,cleaning:t.cleaning},BEDLINE={free:t.readyFor,reserved:t.heldFor,cleaning:t.beingCleaned,occupied:""};
 return <Page data-drawn-doctor="inpatients">
  <Links label={t.pageButtons}><Btn primary tall icon={BedDouble} href={screenPath("M04-S08")}>{t.wardRound}</Btn></Links>
  <Links label={t.pageButtons}><Btn icon={Scissors} onClick={()=>setScreen("theatre")}>{t.theatre}</Btn><Btn icon={FileBadge} onClick={()=>setScreen("death")}>{t.death}</Btn></Links>
  <Links label={t.pageButtons}><Btn icon={Bed} onClick={()=>setSub(3)}>{t.admitTransfer}</Btn><Btn icon={LogOut} onClick={()=>setTab("discharges")}>{t.discharge}</Btn></Links>
  <Head icon={Bed} title={t.title} line={t.line} id="ip-title" actions={<Btn primary icon={Bed} onClick={()=>setDrawer({kind:"admit"})}>{t.admit}</Btn>}/>
  <Tiles label={t.tiles} items={[
   {key:"mine",icon:Users,label:t.mine,value:ready?visits.length:null,why:t.what},
   {key:"see",icon:ClipboardCheck,label:t.toSee,value:null,why:t.noDetail},
   {key:"dis",icon:DoorOpen,label:t.dischargesPlanned,value:ready?planned.length:null,why:t.what},
   {key:"free",icon:Bed,label:t.freeBeds,value:freeBeds,why:t.whatBeds}]}/>
  <Tabs idPrefix="ip" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"mine",label:t.mine,icon:User,count:ready?visits.length:null},{key:"beds",label:t.wardBeds,icon:Bed},{key:"discharges",label:t.discharges,icon:LogOut,count:ready?planned.length:null}]}/>
  <Panel idPrefix="ip" active={tab}>
   {tab==="beds"?<>
    <Unread phase={occupancy.phase} lang={lang} what={t.whatBeds}/>
    {occupancy.phase==="ready"&&<><div className={cx.bar}>
     <span className={cx.pill+" "+cx.rou}><Ic icon={BedDouble}/>{t.occupied}: {counts.occupied}</span><span className={cx.pill+" "+cx.ok}><Ic icon={Bed}/>{t.free}: {counts.free}</span>
     <span className={cx.pill+" "+cx.warn}><Ic icon={Bookmark}/>{t.reserved}: {counts.reserved}</span><span className={cx.pill+" "+cx.grey}><Ic icon={SprayCan}/>{t.cleaning}: {counts.cleaning}</span></div>
     {(occupancy.data??[]).map(w=>{const beds=boards[w.wardId];return <div key={w.wardId} className={cx.gap10+" "+cx.wardBlock}>
      <Card icon={Building2} title={w.name||w.ward} id={"ip-w-"+w.wardId}>
       {beds===undefined?<Unread phase="reading" lang={lang} what={t.whatBeds}/>:beds==="unread"?<Unread phase="failed" lang={lang} what={w.name}/>:
        <div className={cx.beds}>{beds.map(b=>{const k=kind(b),pid=(b.patientId??"").toLowerCase();return <button key={b.bedId} type="button" className={cx.bedTile} data-kind={k} onClick={()=>setDrawer({kind:"bed",ward:w.name||w.ward,b})}>
         <span className={cx.f+" "+cx.between}><b><Ic icon={k==="occupied"?BedDouble:k==="reserved"?Bookmark:Bed}/> {t.bedWord.replace("{b}",b.bed)}</b><span className={cx.bedState} data-kind={k}>{BEDWORD[k]}</span></span>
         {k==="occupied"&&UUID.test(pid)?<span className={cx.bedWho}><PatientWho who={who[pid]} lang={lang} line={(lang==="fr"?"Jour ":"Day ")+(daysSince(b.assignedAt,now)??"—")}/></span>:<small className={cx.bedLine}>{BEDLINE[k]}</small>}
        </button>;})}</div>}
      </Card></div>;})}</>}
   </>:<Card icon={User} title={tab==="discharges"?t.discharges:t.mine} id="ip-list-h">
    <ListBar q={q} onQ={setQ} shown={list.length} total={list.length} lang={lang}/>
    <Unread phase={mine.phase} lang={lang} what={t.what}/>
    {ready&&<Table lang={lang} caption={t.mine} empty={list.length===0} cols={[{icon:Bed,label:t.bed},{icon:User,label:t.patient},{icon:IdCard,label:t.mrn},{icon:Clock,label:t.day},{icon:ClipboardList,label:t.diagnosis},{icon:HeartPulse,label:t.vitals},{icon:ListChecks,label:t.state},{icon:MousePointerClick,label:t.action}]}>
     {list.map(v=><tr key={v.encounterId}>
      <td>{where(v)}</td><td><PatientWho who={who[v.patientId]} lang={lang}/></td>
      <td><span aria-hidden="true">—</span><span className={cx.why}>{t.noDetail}</span></td><td>{daysSince(v.startedAt,now)??"—"}</td>
      <td><span aria-hidden="true">—</span></td><td><span aria-hidden="true">—</span></td>
      <td>{v.stage==="DISCHARGE_PLANNED"?<Pill tone="warn">{t.planned}</Pill>:<Pill tone="rou">{t.active}</Pill>}</td>
      <td><span data-row-actions=""><Btn primary icon={ArrowRight} onClick={()=>setDrawer({kind:"stay",v})}>{t.open}</Btn></span></td>
     </tr>)}
    </Table>}
   </Card>}
  </Panel>
  <More label={t.other}>
   <Btn icon={ChevronRight} onClick={()=>setSub(1)}>{t.assignments}</Btn><Btn icon={Bed} onClick={()=>setSub(2)}>{t.bedBoard}</Btn>
   <Btn icon={Bed} onClick={()=>setSub(3)}>{t.admission}</Btn><Btn icon={Send} onClick={()=>setSub(4)}>{t.transferCo}</Btn>
  </More>
  {ready&&visits.length>0&&<Charts label={t.charts}>
   <Chart icon={Bed} title={t.daysIn}><Bars label={t.daysIn} rows={visits.map((v,i)=>({key:v.encounterId,label:name(v.patientId),value:daysSince(v.startedAt,now)??0,tone:(["navy","blue","green","amber"] as const)[i%4]}))}/></Chart>
   <Chart icon={Building2} title={t.byWard}><Ring word={t.patients} label={t.byWard} rows={[...byWard].map(([w,n],i)=>({key:w,label:w,value:n,tone:(["navy","blue","green","amber"] as const)[i%4]}))}/></Chart>
  </Charts>}
  <div className={cx.end}/>
  {drawer?.kind==="stay"&&<Drawer title={where(drawer.v)} onClose={()=>setDrawer(null)} lang={lang}>
   <PatientWho who={who[drawer.v.patientId]} lang={lang}/><div className={cx.gap10}/>
   <Detail lang={lang} rows={[[t.diagnosis,"—"],[t.day,String(daysSince(drawer.v.startedAt,now)??"—")],[t.vitals,"—"],[t.nurse,"—"]]}/><span className={cx.why}>{t.noDetail}</span>
   <div className={cx.gap10}/>
   <Field id="ip-note" label={t.note}><textarea id="ip-note" className={cx.in} placeholder={t.notePh} aria-describedby="ip-why"/></Field>
   <span id="ip-why" className={cx.why}>{t.notWired}</span>
   <Acts>
    <Btn primary icon={Check} why={t.notWired}>{t.saveRound}</Btn>
    <PatientTaskLink screen="M08-S01" patient={drawer.v.patientId} encounter={drawer.v.encounterId} className={cx.sm}><Ic icon={PillIcon}/>{t.order}</PatientTaskLink>
    <Btn icon={ListChecks} why={t.notWired}>{t.task}</Btn>
    <Btn icon={ArrowRightLeft} onClick={()=>setDrawer({kind:"transfer",v:drawer.v})}>{t.transfer}</Btn>
    <Btn icon={LogOut} onClick={()=>setDrawer({kind:"discharge",v:drawer.v})}>{t.discharge}</Btn>
    <PatientTaskLink screen="M01-S03" patient={drawer.v.patientId} encounter={drawer.v.encounterId} className={cx.sm}><Ic icon={UserRound}/>{t.full}</PatientTaskLink>
   </Acts>
  </Drawer>}
  {drawer?.kind==="bed"&&<Drawer title={drawer.ward+" · "+t.bedWord.replace("{b}",drawer.b.bed)} onClose={()=>setDrawer(null)} lang={lang}>
   <Pill tone={kind(drawer.b)==="reserved"?"warn":kind(drawer.b)==="occupied"?"rou":"ok"}>{BEDWORD[kind(drawer.b)]}</Pill><div className={cx.gap10}/>
   {kind(drawer.b)==="occupied"&&drawer.b.patientId?<PatientWho who={who[drawer.b.patientId.toLowerCase()]} lang={lang}/>:<>
    <Field id="ip-bp" label={t.patient}><select id="ip-bp" className={cx.in} aria-describedby="ip-bwhy"><option>—</option></select></Field>
    <Field id="ip-br" label={t.reason}><input id="ip-br" className={cx.in} aria-describedby="ip-bwhy"/></Field><span id="ip-bwhy" className={cx.why}>{t.notWired}</span>
    <Acts><Btn primary icon={Bed} why={t.notWired}>{t.admitBed}</Btn>{kind(drawer.b)==="reserved"?<Btn icon={Bookmark} why={t.notWired}>{t.release}</Btn>:<Btn icon={Bookmark} why={t.notWired}>{t.reserve}</Btn>}<Btn icon={SprayCan} why={t.notWired}>{t.needsCleaning}</Btn></Acts></>}
  </Drawer>}
  {drawer?.kind==="admit"&&<Drawer title={t.admit} onClose={()=>setDrawer(null)} lang={lang}>
   <Field id="ip-ap" label={t.patient}><select id="ip-ap" className={cx.in} aria-describedby="ip-awhy"><option>—</option></select></Field>
   <Field id="ip-aw" label={t.ward}><select id="ip-aw" className={cx.in}>{(occupancy.data??[]).map(w=><option key={w.wardId}>{w.name||w.ward}</option>)}</select></Field>
   <Field id="ip-ar" label={t.reason}><input id="ip-ar" className={cx.in} aria-describedby="ip-awhy"/></Field><span id="ip-awhy" className={cx.why}>{t.notWired}</span>
   <Acts><Btn primary icon={Bed} why={t.notWired}>{t.request}</Btn></Acts>
  </Drawer>}
  {drawer?.kind==="transfer"&&<Drawer title={t.transfer+" "+name(drawer.v.patientId)} onClose={()=>setDrawer(null)} lang={lang}>
   <Field id="ip-tw" label={t.toWard}><select id="ip-tw" className={cx.in}>{(occupancy.data??[]).map(w=><option key={w.wardId}>{w.name||w.ward}</option>)}</select></Field>
   <Field id="ip-tb" label={t.bed}><select id="ip-tb" className={cx.in} aria-describedby="ip-twhy"><option>—</option></select></Field>
   <Field id="ip-tr" label={t.reason}><input id="ip-tr" className={cx.in} aria-describedby="ip-twhy"/></Field><span id="ip-twhy" className={cx.why}>{t.notWired}</span>
   <Acts><Btn primary icon={Check} why={t.notWired}>{t.doTransfer}</Btn></Acts>
  </Drawer>}
  {drawer?.kind==="discharge"&&<Drawer title={t.discharge+" "+name(drawer.v.patientId)} onClose={()=>setDrawer(null)} lang={lang}>
   <PatientWho who={who[drawer.v.patientId]} lang={lang}/><div className={cx.gap10}/>
   <Field id="ip-dc" label={t.condition}><select id="ip-dc" className={cx.in}><option>{t.improved}</option><option>{t.unchanged}</option><option>{t.against}</option></select></Field>
   <Field id="ip-ds" label={t.summary}><textarea id="ip-ds" className={cx.in} aria-describedby="ip-dwhy"/></Field>
   <Field id="ip-dd" label={t.fuDate}><input id="ip-dd" type="date" className={cx.in} aria-describedby="ip-dwhy"/></Field><span id="ip-dwhy" className={cx.why}>{t.notWired}</span>
   <Acts><Btn primary icon={Check} why={t.notWired}>{t.sign}</Btn></Acts>
  </Drawer>}
 </Page>;
}
export default DoctorInpatients;
