"use client";
/**
 * The side panels of the drawn laboratory dashboard (6-laboratory.html): "Enter results" and "Validate results" (FORMS.enter, FORMS.validate), the
 * patient panel (work("pat")) and the machine log (FORMS.eq). They only read: every step opens on the laboratory pages, where the laboratory service
 * decides who may do it. The "Scan barcode" panel is the shared one of the laboratory pages (lab/drawn/SidePanel.tsx).
 */
import {useEffect,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {AlertTriangle,Check,Dna,FileText,FlaskConical,Microscope,Monitor,Printer,Refrigerator,TestTube} from "lucide-react";
import {bff} from "../../../lib/clinical-bff";
import {labPrintPath} from "../../../lib/lab/events";
import {plainCode} from "../../../lib/dashboards/plain-code";
import {testNameMap} from "../../../lib/consultation/lab-test-names.mjs";
import {nameAlone,namedTests} from "../../../lib/lab/row-words";
import type {Row} from "../../../lib/dashboards/diagnostics.mjs";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../../lib/allergies/allergy-reading.mjs";
import {recordNumber} from "../../../lib/registry/patient-search";
import {facilityDayOf,facilityToday,showTime} from "../../../lib/facility-profile";
import {isToday} from "../../lab/lab-drawn-bits";
import {staffName,useStaffNames} from "../../notes/use-staff-names";
import {Dw6} from "../../drawn/Dw6";
import {LabScanDialog,SidePanel} from "../../lab/drawn/SidePanel";
import {handoffLabTask} from "../../lab/lab-workflow";
import {drawnOverrides,f,pages} from "../../lab/lab-classes";

type Lang="en"|"fr";
const text=(v:unknown)=>v===null||v===undefined?"":String(v);
const initials=(name:string)=>name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"—";
/** Today at the hospital; on the UTC day only while the hospital time zone has not been read (the rule of the Equipment page). */
export const onHospitalDay=(v:unknown)=>{const day=v?facilityDayOf(text(v)):null;return day?day===facilityToday():isToday(v);};
/** The names of the hospital's active test list, so the dashboard says "Full blood count" as the other laboratory pages do, not "Fbc". */
export function useHomeTestNames(){
 const [names,setNames]=useState<Record<string,string>>({});
 useEffect(()=>{let live=true;void bff<{versions:Row[]}>("lab","GET","config/TEST").then(r=>{if(live&&r.ok)setNames(testNameMap(r.data?.versions));});return()=>{live=false;};},[]);
 return names;
}
export const testWords=(r:Row,lang:Lang,names:Record<string,string>)=>namedTests(r,names,lang)||"—";
/** An order is released once its row carries the time its report was released. */
export const isReleased=(r:Row)=>typeof r.releasedAt==="string"&&r.releasedAt!=="";

/** The drawing's panel over the dashboard, inside the drawing's own wrapper: the dashboard is zoomed, a panel is not. */
function HomePanel({title,lang,onClose,children}:{title:string;lang:Lang;onClose:()=>void;children:ReactNode}){
 return createPortal(<Dw6 className={drawnOverrides.host}><div lang={lang}>
  <SidePanel open onClose={onClose} title={title} closeLabel={lang==="fr"?"Fermer":"Close"}>{children}</SidePanel></div></Dw6>,document.body);
}

/** The laboratory's one scan panel on the dashboard. The order found is handed over in memory and opens on its step on the Samples page. */
export function HomeScan({lang,samples,onClose}:{lang:Lang;samples:string;onClose:()=>void}){
 const router=useRouter();
 return <LabScanDialog open lang={lang} onClose={onClose} onOrder={id=>{if(handoffLabTask("M11-S01",{order:id}))router.push(samples);}}/>;
}

/**
 * The orders waiting for a result, or for a second person, one button each. A correction of a released report leaves its order validated, so it is
 * not in the queue: the pending values (GET results/pending) add it here, and give the values the second person will check.
 */
export function WaitingOrders({tests,kind,orders,readable,loading,lang,next,onClose}:{tests:Record<string,string>;kind:"enter"|"validate";orders:Row[];readable:boolean;loading:boolean;lang:Lang;next:(r:Row)=>ReactNode;onClose:()=>void}){
 const w=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [pending,setPending]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  if(kind!=="validate")return;
  let live=true;
  void bff<{results:Row[]}>("lab","GET","results/pending").then(r=>{if(!live)return;if(r.ok&&Array.isArray(r.data?.results))setPending(r.data.results);else setFailed(true);});
  return()=>{live=false;};
 },[kind]);
 const listed=new Set(orders.map(r=>text(r.orderId)));
 const corrections=new Map<string,Row>();
 for(const r of pending??[]){
  const id=text(r.orderId);
  if(!r.amendsResultId||r.waitingFor==="CORRECTED_REPORT"||listed.has(id))continue;
  const seen=corrections.get(id),codes=seen?seen.testCodes as unknown[]:[];
  if(!codes.includes(r.testCode))codes.push(r.testCode);
  corrections.set(id,{orderId:r.orderId,patientId:r.patientId,priority:r.priority,status:"PROCESSED",testCodes:codes,correction:true});
 }
 const list=[...orders,...corrections.values()];
 const names=usePatientNames(list.map(r=>text(r.patientId)||null));
 const value=(r:Row)=>r.valueKind==="NOT_PERFORMED"?w("Not done","Non réalisé"):[text(r.value??r.valueNumeric??r.valueText),text(r.unit)].filter(Boolean).join(" ")||"—";
 const valuesOf=(r:Row)=>(pending??[]).filter(x=>x.orderId===r.orderId&&x.waitingFor!=="CORRECTED_REPORT");
 const problem=!readable||failed;
 return <HomePanel lang={lang} onClose={onClose} title={kind==="enter"?w("Enter results","Saisir les résultats"):w("Validate results","Valider les résultats")}>
  {list.map(r=>{const values=valuesOf(r);return <div key={text(r.specimenId)||text(r.orderId)} className={f.m+" "+f.f} style={{gap:10}}><div style={{flex:1,minWidth:0}}>
    <b>{text(r.patientId)?names(text(r.patientId)):text(r.accessionNo)||"—"}</b>
    <small>{testWords(r,lang,tests)}{values.length>0&&<>: {values.map((x,i)=><span key={text(x.resultId)||i} className={text(x.interpretation).startsWith("CRITICAL")?pages.red:undefined}>{i>0?", ":""}{plainCode(x.analyteCode,lang)} {value(x)}</span>)}</>}{r.correction===true?" · "+w("Correction","Correction"):""}</small></div>
   {next(r)}</div>;})}
  {/* A list that could not be read is said so; it is never shown as "nothing waits". */}
  {problem&&<p className={pages.err} role="alert">{w("Part of the list could not be read. Close the panel and refresh the page.","Une partie de la liste n’a pas pu être lue. Fermez le panneau et actualisez la page.")}</p>}
  {!list.length&&!problem&&(loading||kind==="validate"&&pending===null?<p role="status">{w("Loading…","Chargement…")}</p>
   :<p>{kind==="enter"?w("No sample is waiting for a result.","Aucun échantillon n’attend de résultat."):w("Nothing waits for validation.","Rien n’attend de validation.")}</p>)}
 </HomePanel>;
}

const STAGE:Record<string,[string,string,string]>={REQUESTED:["Requested","Demandé","muted"],ACCEPTED:["To collect","À prélever","warn"],RECOLLECT_REQUIRED:["Rejected","Rejeté","bad"],COLLECTED:["Collected","Prélevé","info"],
 RECEIVED:["Received","Reçu","ok"],PROCESSED:["Entered","Saisi","warn"],VERIFIED:["Validated","Validé","ok"],CANCELLED:["Cancelled","Annulé","muted"]};

/** The drawn Patient panel: who it is, the allergy line, today's requests, the earlier ones, and the next step of the most recent open request. */
export function LabPatientPanel({tests,patient,name,lang,next,onClose}:{tests:Record<string,string>;patient:string;name:string;lang:Lang;next:(r:Row)=>ReactNode;onClose:()=>void}){
 const w=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [orders,setOrders]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 const allergy=usePatientAllergyStatus(patient,lang);
 useEffect(()=>{let live=true;setOrders(null);setFailed(false);
  void bff<{orders:Row[]}>("lab","GET","patients/"+patient.toLowerCase()+"/orders").then(r=>{if(!live)return;if(r.ok&&Array.isArray(r.data?.orders))setOrders(r.data.orders);else setFailed(true);});
  return()=>{live=false;};},[patient]);
 const all=[...(orders??[])].sort((a,b)=>text(b.requestedAt).localeCompare(text(a.requestedAt)));
 const today=all.filter(r=>onHospitalDay(r.requestedAt)),earlier=all.filter(r=>!onHospitalDay(r.requestedAt));
 const openOne=all.find(r=>r.status!=="CANCELLED"&&!isReleased(r));
 const line=(r:Row)=>{
  const id=text(r.orderId),x:[string,string,string]=isReleased(r)?["Released","Libéré","ok"]:STAGE[text(r.status)]??[plainCode(r.status,"en"),plainCode(r.status,"fr"),"muted"],to="/workforce/laboratory/results?order="+id;
  return <div key={id} className={f.m+" "+f.f} style={{gap:10,flexWrap:"wrap"}}><div style={{flex:1,minWidth:0}}><b>{testWords(r,lang,tests)}</b><small>{showTime(text(r.requestedAt))}</small></div>
   <span className={pages.pill+" "+(pages[x[2]]??"")}>{w(x[0],x[1])}</span>
   {/* Open shows the order on its step; on a released order that is the report, with Correct. */}
   {r.status!=="CANCELLED"&&<Link className={pages.chip} href={to} onClick={e=>workspaceNavigationIntent(e,to)}><FileText aria-hidden="true"/>{isReleased(r)?w("View report","Voir le compte rendu"):w("Open","Ouvrir")}</Link>}
   {isReleased(r)&&labPrintPath(id)&&<a className={pages.chip} href={labPrintPath(id)} target="_blank" rel="noopener"><Printer aria-hidden="true"/>{w("Preview","Aperçu")}</a>}</div>;
 };
 const [tone,icon,words]=allergy.status==="present"?[f.wr,<AlertTriangle key="i" aria-hidden="true"/>,w("Allergy","Allergie")+": "+allergy.summary]
  :allergy.status==="none"?[f.wk,<Check key="i" aria-hidden="true"/>,w("No known allergy","Aucune allergie connue")]:[f.wy,<AlertTriangle key="i" aria-hidden="true"/>,allergyGapWords(allergy.why,lang)];
 return <HomePanel lang={lang} onClose={onClose} title={w("Patient","Patient")}>
  <div className={f.m+" "+f.f} style={{gap:10}}><span className={f.av} aria-hidden="true">{initials(name)}</span><div style={{flex:1}}><b>{nameAlone(name)}</b><small>{recordNumber(patient)} · {w("Laboratory","Laboratoire")}</small></div></div>
  <div className={pages.w+" "+tone}>{icon}<span>{words}</span></div>
  {failed?<p className={pages.err} role="alert">{w("The patient’s tests could not be read.","La liste des examens n’a pas pu être lue.")}</p>
   :orders===null?<p role="status">{w("Loading…","Chargement…")}</p>
   :<><b>{w("Today","Aujourd’hui")}</b>{today.length?today.map(line):<p className={pages.empty}>{w("No laboratory request today.","Aucune demande de laboratoire aujourd’hui.")}</p>}
    <b>{w("Earlier results","Résultats antérieurs")}</b>{earlier.length?earlier.map(line):<p className={pages.empty}>{w("No earlier laboratory order.","Aucune demande de laboratoire antérieure.")}</p>}
    {openOne&&<div className={f.acts}>{next(openOne)}</div>}</>}
 </HomePanel>;
}

/** The drawn icon of each kind of machine, read from the name the hospital gave it, as on the Equipment page. It decides nothing. */
const MACHINE_ICONS:[RegExp,typeof Monitor][]=[[/microscop/i,Microscope],[/pcr|gene|mol[eé]cul/i,Dna],[/fridge|refrig|r[eé]frig|freez|cong[eé]l/i,Refrigerator],[/immuno/i,TestTube],[/bioch|chem|chim/i,FlaskConical]];
export function MachineIcon({name}:{name:string}){const Icon=MACHINE_ICONS.find(([re])=>re.test(name))?.[1]??Monitor;return <Icon aria-hidden="true"/>;}
/** The drawn pill of a machine: Normal, or Busy while in use. A machine that is stopped or failed its control says so instead. */
export function machineState(a:Row,lang:Lang):{label:string;tone:"ok"|"bad";dot:"ok"|"busy"|"bad"}{
 const w=(en:string,fr:string)=>lang==="fr"?fr:en;
 if(a.qcFailed===true)return {label:w("QC failed","CQ échoué"),tone:"bad",dot:"bad"};
 if(a.status==="ONLINE")return {label:w("Normal","Normal"),tone:"ok",dot:"ok"};
 if(a.status==="IN_USE")return {label:w("Busy","Occupé"),tone:"bad",dot:"busy"};
 return {label:w("Stopped","À l’arrêt"),tone:"bad",dot:"bad"};
}

/** The drawn Machine log: the latest events the analyzer register gives for this machine (five at most), and its last control. */
export function MachineLog({machine,lang,equipment,onClose}:{machine:Row;lang:Lang;equipment:string;onClose:()=>void}){
 const w=(en:string,fr:string)=>lang==="fr"?fr:en;
 const staff=useStaffNames();
 const events=Array.isArray(machine.events)?machine.events as Row[]:[];
 const word=(k:unknown)=>k==="FAULT_REPORTED"?w("Fault reported","Panne signalée"):k==="MAINTENANCE_DONE"?w("Maintenance done","Maintenance effectuée"):k==="RETURNED_TO_SERVICE"?w("Returned to service","Remise en service"):plainCode(k,lang);
 const outcome=text(machine.lastQcOutcome);
 return <HomePanel lang={lang} onClose={onClose} title={w("Machine log","Journal de l’appareil")+" · "+(text(machine.display)||text(machine.analyzerCode)||"—")}>
  {outcome&&<div className={f.m}><b>{outcome==="PASSED"?w("Control passed","Contrôle réussi"):outcome==="FAILED"?w("Control failed","Contrôle échoué"):w("Control with a warning","Contrôle avec avertissement")}</b><small>{showTime(text(machine.lastQcAt))}</small></div>}
  {events.map((e,i)=><div key={text(e.eventId)||i} className={f.m}><b>{word(e.eventKind)}</b><small>{showTime(text(e.performedAt))} · {staffName(staff,text(e.performedBy)||null,lang)}</small>{text(e.note)&&<small>{text(e.note)}</small>}</div>)}
  {!outcome&&!events.length&&<p className={pages.empty}>{w("Nothing is recorded for this machine yet.","Rien n’est encore enregistré pour cet appareil.")}</p>}
  {events.length>=5&&<p className={pages.hint}>{w("The latest five events are shown.","Les cinq derniers événements sont affichés.")}</p>}
  <div className={f.acts}><Link className={pages.chip} href={equipment} onClick={e=>workspaceNavigationIntent(e,equipment)}><Monitor aria-hidden="true"/>{w("Equipment","Équipement")}</Link></div>
 </HomePanel>;
}
