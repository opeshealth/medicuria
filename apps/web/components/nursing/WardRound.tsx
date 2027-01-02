"use client";
/**
 * Ward round (owner's drawings ward.js and ward2.js, inside nurse-dashboard.html and doctor-dashboard.html): one screen shared by the nurse
 * and the doctor. The markup and ward-round.module.css copy the drawing (owner instruction 2026-12-13): head card, the bed-by-bed table,
 * then per patient the summary card (nurse), the "What are you checking?" card, the form of the chosen check and "Chart today and before".
 *
 * Where each part comes from (no clinical limit or rule is held here):
 *  - the checks of each patient, the admission reason, due times, doctor's orders and "Add a check": the stay's ward-check list
 *    (M10, GET/POST /api/v1/clinical/nursing/encounters/{id}/ward-checks through /api/nursing/proxy);
 *  - wound, drip line, falls and bedsores, "Something else": ward-check entries (POST .../ward-check-entries); the server says if worrying;
 *  - vital signs, pain, oxygen, blood sugar, fluids: the existing M06 observation commands; the hospital's reviewed alert limits and the
 *    platform NEWS2 response say whether a reading is worrying.
 *  - the summary card's warning score and 24 h fluids, and "Chart today and before": the stay's own M06 readings and the ward fluid chart
 *    (M04, V700), read again after each save. The score is NEWS2 through lib/triage-news, from the last complete set of vital signs.
 * A refused or failed read is said in words inside the drawn block; it is never shown as "nothing to do".
 */
import {fetchTwice} from "../../lib/read-again.mjs";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {handsSince} from "../app-shell/person-now";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {BedMark} from "../ui/BedMark";
import {WordIcon} from "../ui/WordIcon";
import {CloudOff,ArrowUpDown,Printer,Search,Activity,ArrowLeft,ArrowLeftRight,ArrowRight,Bandage,Bed,Check,CircleHelp,ClipboardPlus,Droplet,Droplets,Footprints,HeartPulse,LineChart,LogOut,NotebookText,Pencil,Phone,Pill,Plus,RotateCw,Siren,Stethoscope,Syringe,TriangleAlert,Wind,X} from "lucide-react";
import type {AllergyState} from "../dashboards/kit/index";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import {readSavedWard,saveWard} from "../../lib/beds/ward-memory";
import {startWard} from "../../lib/nursing/my-ward";
import {stateLabel} from "../../lib/clinical/server-message";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {triageNews,type NewsResponse} from "../../lib/triage-news.mjs";
import {staffName} from "../notes/use-staff-names";
import {useWardStaff} from "./use-ward-staff";
import {nursingCall} from "../../lib/nursing/client";
import {alertsReached} from "../../lib/nursing/alert-reached.mjs";
import {uuidV4} from "../../lib/uuid";
import {recordVitalRound,ROUND_NOT_NOTED} from "../../lib/nursing/vital-round";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {facilityDay} from "../../lib/facility-format";
import {DOCTOR_REPORT_TEXT,readNurseScreenExtras,tellTheDoctor,type DoctorReport} from "./nurse-doctor-report";
import {printNurseList} from "./NursePrintSheet";
import {NurseTransfusion} from "./NurseTransfusion";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {heldWords,sendVitalSet} from "../../lib/observations/vital-set.mjs";
import {observationSessionBoundary} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {MAX_ALLERGY_READS,SOURCES,allergyStateOfRead,boardUrl,hasRows,parserFor,readPhase,validId as validRecordId,type Allergy,type Read} from "../../lib/dashboards/nurse.mjs";
import {
 ADDABLE,addWardCheck,bedInHand,buildCaptureDraft,checkOf,checksFor,fluidTotals,inChartUnits,initialValues,listedChecks,newsFor,nextBed,madeToday,observationEntries,ordersOf,overdue,
 readWardCheckEntries,readWardChecks,readWardChecksTogether,reasonError,reasonWords,recordWardCheckEntry,roundBeds,toCheckToday,unusualFields,validateCheck,withoutHeld,worryOf,WARD_ROUND_TEXT,
 type AlertRead,type CaptureDraft,type CheckId,type NursingCall,type Plan,type ReadyPlan,type Role,type StayEntry,type Values,type Worry,
} from "./ward-round.mjs";
import {readAllergies} from "../../lib/dashboards/read-allergies";
import {PageMore} from "../dashboards/doctor/PageMore";
import {WardRoundNote} from "./WardRoundNote";
import {NurseNewTask} from "./NurseNewTask";
import {useTriageOptions} from "../../lib/triage/use-triage-options";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {GLUCOSE_UNITS} from "../../lib/triage/vital-range.mjs";
import styles from "./ward-round.module.css";

type Lang="en"|"fr";
type T=Readonly<Record<string,string>>;
/** assignedAt: when the patient took this bed; the drawn "In for" adds "day n" of the stay from it. */
export type WardRoundBed={bedId:string;bed:string;room?:string|null;patientId:string|null;encounterId:string|null;assignedAt?:string|null;lastRoundAt?:string|null;lastNews2?:number|null;lastNews2At?:string|null;allergy:AllergyState};
/** ids: the observations or the entry this save made, so the entry is not listed twice once the chart has been read again. */
type Saved={at:string;kind:CheckId;line:string;ids?:string[]};
type Told="idle"|"busy"|"done"|"refused"|"failed"|"reported"|"kept"|"unsure";
type Shown={lines:string[];alerts:Worry|null};
type Heading="h1"|"h2";

/** The M10 ward-check calls go through the same-origin nursing proxy (CSRF header on POST, no scope sent). */
const call:NursingCall=(method,route,body,query)=>nursingCall(method,route,body,query);
/** Icons of the drawing (tabler) as their Lucide equivalents, one stroke width. */
const ICON:Record<CheckId,typeof HeartPulse>={vitals:HeartPulse,pain:Activity,oxygen:Wind,glucose:Droplets,fluids:Droplet,wound:Bandage,drip:Syringe,falls:Footprints,incident:NotebookText,review:Stethoscope};
const REFUSED=[400,401,403,404,409,422];
const read=async(url:string)=>{try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});return r.status===200?await r.json():null;}catch{return null;}};
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");

/** Words of the drawn summary card, its task buttons and the stay's chart (3-nurse.html and its French dictionary). */
const BEDSIDE_TEXT={
 en:{score:"Warning score {n} ({t})",tellNow:" · tell the doctor now",noVitals:"No vital signs yet",incomplete:"No complete set of vital signs yet",scoreUnread:"The warning score could not be read",
  fluids:"Fluids in 24 h: in {i} mL · out {o} mL · balance {b} mL",fluidsUnread:"Fluids in 24 h could not be read",
  transfer:"Transfer",discharge:"Discharge",blood:"Blood transfusion",loading:"Loading…",partial:"Part of the chart could not be read. This does not mean nothing was recorded.",
  task:"Give a task",saveNext:"Save and next patient",saveEnd:"Save and end the round",saveNote:"The round note is not saved yet. Save it or clear it first.",saveBlood:"What you typed about the transfusion is not sent yet. Send it or clear it first.",onOxygen:"on oxygen",
  weight:"Weight",out:"Out",in:"In",notInBed:"This patient is not in a bed. Choose a patient from the list.",leftBed:"This patient has left this bed. What you typed is still here."},
 fr:{score:"Score d’alerte {n} ({t})",tellNow:" · prévenir le médecin",noVitals:"Pas encore de signes vitaux",incomplete:"Pas encore de série complète de signes vitaux",scoreUnread:"Le score d’alerte n’a pas pu être lu",
  fluids:"Liquides 24 h : entrées {i} mL · sorties {o} mL · bilan {b} mL",fluidsUnread:"Les liquides des 24 h n’ont pas pu être lus",
  transfer:"Transfert",discharge:"Sortie",blood:"Transfusion",loading:"Chargement…",partial:"Une partie du dossier n’a pas pu être lue. Cela ne veut pas dire que rien n’a été enregistré.",
  task:"Confier une tâche",saveNext:"Enregistrer et patient suivant",saveEnd:"Enregistrer et finir la tournée",saveNote:"La note de visite n’est pas encore enregistrée. Enregistrez-la ou effacez-la d’abord.",saveBlood:"Votre saisie sur la transfusion n’est pas encore envoyée. Envoyez-la ou effacez-la d’abord.",onOxygen:"sous oxygène",
  weight:"Poids",out:"Sorties",in:"Entrées",notInBed:"Ce patient n’est pas dans un lit. Choisissez un patient dans la liste.",leftBed:"Ce patient a quitté ce lit. Votre saisie est conservée."},
} as const;

/** The readings of a stay shown on the chart: the check each code belongs to and the field that names it. */
const CHART_CODES:Record<string,[CheckId,string]>={
 BODY_TEMPERATURE:["vitals","temp"],BP_SYSTOLIC:["vitals","sbp"],BP_DIASTOLIC:["vitals","dbp"],HEART_RATE:["vitals","hr"],RESPIRATORY_RATE:["vitals","rr"],
 CONSCIOUSNESS_AVPU:["vitals","avpu"],SPO2_ROOM_AIR:["oxygen","spo2"],SPO2_ON_OXYGEN:["oxygen","spo2"],OXYGEN_FLOW_RATE:["oxygen","flow"],
 PAIN_SCORE:["pain","score"],BLOOD_GLUCOSE:["glucose","value"],BODY_WEIGHT:["vitals","weight"],
 FLUID_INTAKE_ORAL:["fluids","oral"],FLUID_INTAKE_IV:["fluids","iv"],URINE_OUTPUT:["fluids","urine"],FLUID_OUTPUT_OTHER:["fluids","other"],
};
const NEWS_CODES=["BODY_TEMPERATURE","BP_SYSTOLIC","HEART_RATE","RESPIRATORY_RATE","CONSCIOUSNESS_AVPU"] as const;
const SPO2_CODES=["SPO2_ROOM_AIR","SPO2_ON_OXYGEN"] as const;
const FLUID_IN=["FLUID_INTAKE_ORAL","FLUID_INTAKE_IV"],FLUID_OUT=["URINE_OUTPUT","FLUID_OUTPUT_OTHER"];
/** Readings that no longer count: they stay on the chart, crossed out. */
export const VOID_STATES=["REJECTED","INVALIDATED","CORRECTED"];
export type Reading={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;author:string|null};
type FluidEntry={entryId:string;direction:"IN"|"OUT";description:string;volumeMl:number;measuredAt:string;recordedBy:string|null;enteredInError:boolean};
/** failed: the codes that could not be read. fluidChart, entries (wound, drip line, falls, incident): null when they could not be read. */
type StayChart={readings:Reading[];failed:string[];fluidChart:FluidEntry[]|null;entries:{items:StayEntry[];more:boolean}|null};
const counts=(r:Reading)=>!VOID_STATES.includes(r.status);

/** Every reading of one code, page by page (the service answers oldest first, 100 at a time); null when a page is refused or fails. */
export async function readCode(pid:string,enc:string,code:string,live:()=>boolean):Promise<Reading[]|null>{
 const out:Reading[]=[];
 for(let after="";live();){
  const b=await read(`/api/clinical/longitudinal/${encodeURIComponent(pid)}/${encodeURIComponent(enc)}/observations?code=${encodeURIComponent(code)}&limit=100${after?"&afterId="+encodeURIComponent(after):""}`);
  if(b?.patientId!==pid||b?.encounterId!==enc||!Array.isArray(b?.data?.observations))return null;
  for(const x of b.data.observations)out.push({id:x.id,code:x.code,value:x.value,unit:x.unit,measuredAt:x.measuredAt,status:x.status,author:typeof x.author==="string"?x.author:null});
  if(typeof b.data.nextCursor!=="string")return out;
  after=b.data.nextCursor;
 }
 return null;
}
/** The untimed checks of a stay already made today, by anyone, for the handover. null: could not be read, so none may be called made. */
export async function checksMadeToday(pid:string,enc:string,plan:Plan,zone:string|null|undefined):Promise<Set<string>|null>{
 const open=toCheckToday(plan).filter(c=>!c.dueAt).map(c=>c.kind);
 if(!open.length)return new Set();
 const made:{kind:string;day:string}[]=[];
 const entries=await readWardCheckEntries(call,enc);
 if(!entries)return null;
 for(const e of entries.items)made.push({kind:e.kind,day:facilityDay(e.recordedAt,zone)});
 for(const code of Object.keys(CHART_CODES).filter(c=>open.includes(CHART_CODES[c][0]))){
  const rows=await readCode(pid,enc,code,()=>true);
  if(!rows)return null;
  for(const r of rows)if(counts(r))made.push({kind:CHART_CODES[code][0],day:facilityDay(r.measuredAt,zone)});
 }
 return madeToday(plan,made,facilityToday());
}
/** The stay's chart, read when the patient is opened and again after each save (tick). null while the first read runs. */
function useStayChart(pid:string,enc:string,tick:number):StayChart|null{
 const [chart,setChart]=useState<StayChart|null>(null);
 useEffect(()=>{
  let live=true;const on=()=>live;
  const queue=Object.keys(CHART_CODES),readings:Reading[]=[],failed:string[]=[];
  const worker=async()=>{for(let code=queue.shift();code&&live;code=queue.shift()){const rows=await readCode(pid,enc,code,on);if(rows)readings.push(...rows);else failed.push(code);}};
  void (async()=>{
   const [fluid,entries]=await Promise.all([bff<{encounterId?:string;entries?:FluidEntry[]}>("beds","GET","fluid-balance/"+enc),readWardCheckEntries(call,enc),...Array.from({length:4},worker)]);
   if(live)setChart({readings,failed,fluidChart:fluid.ok&&fluid.data?.encounterId===enc&&Array.isArray(fluid.data.entries)?fluid.data.entries:null,entries});
  })();
  return()=>{live=false;};
 },[pid,enc,tick]);
 return chart;
}
/** NEWS2 of the last complete set of vital signs (all taken at one moment); null when there is none. */
export function lastScore(readings:Reading[],who?:{age?:number|null}|null):{total:number;response:NewsResponse;at:string}|null{
 const sets=new Map<string,Reading[]>();
 for(const r of readings)if(counts(r))sets.set(r.measuredAt,[...(sets.get(r.measuredAt)??[]),r]);
 for(const [at,set] of [...sets].sort((a,b)=>Date.parse(b[0])-Date.parse(a[0]))){
  if(!NEWS_CODES.every(c=>set.some(r=>r.code===c))||!SPO2_CODES.some(c=>set.some(r=>r.code===c)))continue;
  const n=triageNews(set.map(r=>({code:r.code==="CONSCIOUSNESS_AVPU"?"AVPU":r.code,value:r.value})),who);
  if(n)return {total:n.total,response:n.response,at};
 }
 return null;
}
/** Fluids of the last 24 hours, from the round's own amounts and the ward fluid chart; entries that no longer count are left out. */
function dayFluids(chart:StayChart,now=Date.now()):{i:number;o:number}{
 const recent=(at:string)=>{const x=Date.parse(at);return x>now-86400000&&x<=now;};
 let i=0,o=0;
 for(const r of chart.readings)if(counts(r)&&recent(r.measuredAt)){if(FLUID_IN.includes(r.code))i+=Number(r.value)||0;else if(FLUID_OUT.includes(r.code))o+=Number(r.value)||0;}
 for(const f of chart.fluidChart??[])if(!f.enteredInError&&recent(f.measuredAt)){if(f.direction==="IN")i+=f.volumeMl;else o+=f.volumeMl;}
 return {i,o};
}
type ChartRow={key:string;at:string;by:string|null;kind:CheckId;parts:{text:string;bad:string|null}[]};
/** The chart's rows, newest first: readings taken at one moment by one person are one row. */
function chartRows(chart:StayChart,t:T,lang:Lang):ChartRow[]{
 const b=BEDSIDE_TEXT[lang],sets=new Map<string,Reading[]>();
 for(const r of chart.readings){const k=r.measuredAt+"|"+(r.author??"");sets.set(k,[...(sets.get(k)??[]),r]);}
 const order=Object.keys(CHART_CODES);
 const rows:ChartRow[]=[...sets].map(([key,set])=>{
  const list=[...set].sort((x,y)=>order.indexOf(x.code)-order.indexOf(y.code)),kinds=list.map(r=>CHART_CODES[r.code][0]);
  return {key,at:list[0].measuredAt,by:list[0].author,kind:kinds.includes("vitals")?"vitals":kinds[0],parts:list.map(r=>{
   const [kind,field]=CHART_CODES[r.code],name=r.code==="BODY_WEIGHT"?b.weight:(t[kind+"_"+field]??r.code).replace(/ \(.*\)$/,"");
   return {text:name+": "+(r.code==="CONSCIOUSNESS_AVPU"?t["opt_"+r.value]??r.value:r.value+(r.unit?" "+r.unit:"")),bad:counts(r)?null:stateLabel(r.status,lang)};})};
 });
 for(const f of chart.fluidChart??[])rows.push({key:f.entryId,at:f.measuredAt,by:f.recordedBy,kind:"fluids",parts:[{text:(f.direction==="IN"?b.in:b.out)+": "+f.description+" · "+f.volumeMl+" mL",bad:f.enteredInError?stateLabel("ENTERED_IN_ERROR",lang):null}]});
 for(const e of chart.entries?.items??[]){
  const said=(checkOf(e.kind)?.fields??[]).filter(f=>{const v=e.answers[f.id];return f.type==="check"?v===true||v==="YES":v!==null&&v!==undefined&&String(v).trim()!=="";})
   .map(f=>({text:(t[e.kind+"_"+f.id]??f.id).replace(/ \(.*\)$/,"")+": "+(f.type==="check"?t.opt_YES:f.type==="select"?t["opt_"+String(e.answers[f.id])]??String(e.answers[f.id]):String(e.answers[f.id])),bad:null}));
  rows.push({key:e.entryId,at:e.recordedAt,by:e.recordedBy,kind:e.kind,parts:[...(e.worrying?[{text:t.worrying+(e.reasons.length?": "+e.reasons.map(c=>reasonWords(c,lang)).join(", "):""),bad:null}]:[]),...said]});
 }
 return rows.sort((x,y)=>Date.parse(y.at)-Date.parse(x.at));
}

/** The allergy line, from the board's own allergy read. A read that failed or was not made is "unverified", never "none". */
export function allergyStateOf(a:Read<Allergy>|undefined,lang:string):AllergyState{return allergyStateOfRead(a?.phase,a?.rows?.[0],lang);}

/** The drawing's head card: icon tile, title and the line under it, actions on the right. */
function Head({as:H,id,title,sub,children,focus}:{as:Heading;id:string;title:string;sub:string;children?:ReactNode;focus?:boolean}){
 const ref=useRef<HTMLHeadingElement|null>(null);
 useEffect(()=>{if(focus)ref.current?.focus();},[focus]);
 return <div className={styles.head}>
  <span className={styles.tile} aria-hidden="true"><Bed/></span>
  <div className={styles.titleBox}><H id={id} ref={ref} tabIndex={focus?-1:undefined} className={styles.title}>{title}</H><div className={styles.sub}>{sub}</div></div>
  {children?<div className={styles.headActions}>{children}</div>:null}
 </div>;
}

/** The stay's check lists, read together for the whole ward; bed by bed (four at a time) only from a service that does not know that read yet. */
function usePlans(list:{encounterId:string}[]){
 const [plans,setPlans]=useState<Map<string,Plan>>(new Map());
 const ids=list.map(b=>b.encounterId).join(",");
 useEffect(()=>{
  let live=true;const queue=ids?ids.split(","):[];
  const worker=async()=>{for(let e=queue.shift();e;e=queue.shift()){const p=await readWardChecks(call,e);if(!live)return;const id=e;setPlans(m=>new Map(m).set(id,p));}};
  void (async()=>{
   const first=queue.slice(0,50),all=first.length?await readWardChecksTogether(call,first):{};
   if(!live)return;
   if(all){setPlans(m=>new Map([...m,...Object.entries(all)]));queue.splice(0,50);}
   await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
  })();
  return()=>{live=false;};
 },[ids]);
 const set=useCallback((encounterId:string,p:Plan)=>setPlans(m=>new Map(m).set(encounterId,p)),[]);
 return [plans,set] as const;
}

/** The round for one ward. beds come from the ward board the caller already reads (nurse home) or from WardRoundScreen. head: the list's head card (screen only). */
export function WardRound({lang,role="nurse",wardId,startFirst=false,wardLabel,beds,nameOf:givenNameOf,initialPatient,onRecorded,head,heading="h2"}:{
 /** wardId: the ward of these beds, for the round note. startFirst: the round opens on its first patient; "Ward round" goes back to the list. */
 lang:Lang;role?:Role;wardId?:string;startFirst?:boolean;wardLabel?:string;beds:WardRoundBed[];nameOf?:(id:string|null|undefined)=>string;initialPatient?:string|null;onRecorded?:()=>void;head?:ReactNode;heading?:Heading;
}){
 const t=WARD_ROUND_TEXT[lang] as T;
 const list=useMemo(()=>roundBeds(beds),[beds]);
 const ownNames=usePatientNames(givenNameOf?[]:list.map(b=>b.patientId));
 const nameOf=givenNameOf??ownNames;
 const [plans,setPlan]=usePlans(list);
 /** "Print round sheet": the round just read, one line for each bed. A bed whose plan is not read says so. */
 const printRound=()=>printNurseList(t.title,[t.wardAndBed,t.patient,t.inFor,t.toCheck,t.lastEntry],list.map(b=>{const p=plans.get(b.encounterId),due=p&&p.phase==="ready"?toCheckToday(p):null;
  return [where(b),nameOf(b.patientId),!p?"…":p.phase==="ready"?p.admissionReason:t.planUnread,!p?"…":due===null?t.planUnread:due.length?due.map(c=>t["check_"+c.kind]).join(", "):t.nothingListed,b.lastRoundAt?showTime(b.lastRoundAt):t.nothingYet];}),lang);
 const [open,setOpen]=useState<string|null>(null);
 const zone=useFacilityProfile().timeZone;
 const opened=useRef(false);
 useEffect(()=>{if(!opened.current&&initialPatient&&list.some(b=>b.patientId===initialPatient)){opened.current=true;setOpen(initialPatient);}},[initialPatient,list]);
 // The round begins at the first bed that has no round today; when every bed has one, at the first bed.
 useEffect(()=>{
  if(!startFirst||opened.current||!list.length)return;
  opened.current=true;
  const today=facilityToday(),first=list.find(b=>!b.lastRoundAt||facilityDay(b.lastRoundAt,zone)!==today)??list[0];
  setOpen(first.patientId);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[startFirst,list]);
 // The open patient stays open when the beds are read again without him (moved or gone meanwhile), so typed values are not lost.
 const inHand=useRef<{ward?:string;bed:typeof list[number]|null}>({bed:null});
 const {bed,left}=bedInHand(list,open,inHand.current.ward===wardId?inHand.current.bed:null);
 inHand.current={ward:wardId,bed};
 // Drawn list tools (FINAL-nurse.html ward round): "Search this list" with "{n} of {t}", and every column header sorts.
 const [query,setQuery]=useState("");
 const [sort,setSort]=useState<{key:SortKey;dir:1|-1}>({key:"bed",dir:1});
 // "day n": the calendar day of the stay in this bed, in the hospital's time zone (day 1 is the day the bed was taken).
 const dayOf=(at:string|null|undefined):number|null=>{const from=at?facilityDay(at,zone):"",to=facilityToday();if(!from||!to)return null;const n=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;return n>=1?n:null;};
 const shown=useMemo(()=>{
  const q=query.trim().toLocaleLowerCase(),reason=(b:{encounterId:string})=>{const p=plans.get(b.encounterId);return p&&p.phase==="ready"?p.admissionReason??"":"";};
  const due=(b:{encounterId:string})=>{const p=plans.get(b.encounterId);return p&&p.phase==="ready"?toCheckToday(p).length:-1;};
  const key=(b:typeof list[number]):string|number=>sort.key==="patient"?nameOf(b.patientId):sort.key==="inFor"?reason(b):sort.key==="toCheck"?due(b):sort.key==="last"?(b.lastRoundAt??""):b.bed;
  return list.filter(b=>!q||[b.bed,nameOf(b.patientId),reason(b)].some(s=>s.toLocaleLowerCase().includes(q)))
   .sort((x,y)=>{const a=key(x),b=key(y);return (typeof a==="number"&&typeof b==="number"?a-b:String(a).localeCompare(String(b),lang,{numeric:true}))*sort.dir;});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[list,plans,query,sort,lang]);
 const where=(b:{bed:string})=>(wardLabel?wardLabel+" · ":"")+t.bed+" "+b.bed;
 if(bed)return <Bedside key={bed.patientId+":"+bed.encounterId} lang={lang} role={role} t={t} bed={bed} left={left} wardId={wardId} where={where(bed)} nameOf={nameOf} heading={heading}
  plan={plans.get(bed.encounterId)??null} setPlan={p=>setPlan(bed.encounterId,p)}
  next={nextBed(list,bed.patientId)} onBack={()=>setOpen(null)} onNext={id=>{setOpen(id);if(typeof window!=="undefined")window.scrollTo(0,0);}} onRecorded={onRecorded}/>;
 return <section className={styles.root} aria-labelledby={head?"ward-round-title":undefined} aria-label={head?undefined:t.title} data-ward-round="list">
  {head}
  <div className={styles.card}>
   {!list.length?<p className={styles.empty}>{t.noBeds}</p>
   :<>
    <div className={styles.bar}>
     <label className={styles.search}><Search aria-hidden="true"/><input type="search" aria-label={t.searchList} placeholder={t.searchList} value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off"/></label>
     <span className={styles.count} role="status">{fill(t.shownOf,{n:shown.length,t:list.length})}</span>
    </div>
    <table className={cx("list-rows",styles.roundList)} aria-label={t.title}>
    <thead><tr>
     {([["bed",t.wardAndBed],["patient",t.patient],["inFor",t.inFor],["toCheck",t.toCheck],["last",t.lastEntry]] as [SortKey,string][]).map(([k,label])=>
      <th scope="col" key={k} aria-sort={sort.key===k?(sort.dir===1?"ascending":"descending"):undefined}><button type="button" className={styles.sortBtn} onClick={()=>setSort(s=>({key:k,dir:s.key===k?-s.dir as 1|-1:1}))}>{label}<ArrowUpDown aria-hidden="true"/></button></th>)}
     <th scope="col"><WordIcon words={t.action}/>{t.action}</th>
    </tr></thead>
    <tbody>{shown.map(b=>{const p=plans.get(b.encounterId);return <tr key={b.bedId} data-ward-round-bed={b.bed}>
     <td data-label={t.wardAndBed}><b className={styles.n}><BedMark/>{where(b)}</b></td>
     <td data-label={t.patient}><b className={styles.n}>{nameOf(b.patientId)}</b></td>
     <td data-label={t.inFor}>{!p?"…":p.phase==="ready"?(p.admissionReason?p.admissionReason+(dayOf(b.assignedAt)?" · "+fill(t.dayN,{n:String(dayOf(b.assignedAt))}):""):<span className={styles.g}>{t.notListed}</span>):<span className={styles.g}>{t.planUnread}</span>}</td>
     <td data-label={t.toCheck}>{!p?"…":p.phase!=="ready"?<span className={styles.g}>{t.planUnread}</span>
      :(()=>{const due=toCheckToday(p);return due.length?due.map((c,i)=>{const late=overdue(c.dueAt);return <span key={c.kind}>{i?" ":""}<span className={cx(styles.pill,late?styles.urg:styles.warn)}>{t["check_"+c.kind]+(c.dueAt?" · "+showTime(c.dueAt)+(late?" "+t.overdue:""):"")}</span></span>;})
       :<span className={cx(styles.pill,styles.ok)}>{t.nothingListed}</span>;})()}</td>
     <td data-label={t.lastEntry}>{b.lastRoundAt?showTime(b.lastRoundAt):t.nothingYet}</td>
     <td data-label={t.action}><button type="button" className={cx(styles.sm,styles.p)} onClick={()=>setOpen(b.patientId)} aria-label={t.seePatient+": "+nameOf(b.patientId)+", "+where(b)}><Bed aria-hidden="true"/>{t.seePatient}</button></td>
    </tr>;})}</tbody>
   </table>
   {!shown.length&&<p className={styles.empty}>{t.noMatch}</p>}
   </>}
  </div>
  {list.length>0&&<>
   <div className={styles.printRow}><button type="button" className={cx("button-secondary",styles.printBtn)} aria-haspopup="dialog" onClick={printRound} data-ward-round-print=""><Printer aria-hidden="true"/>{t.printSheet}</button></div>
   <div className={styles.charts} data-ward-round-charts>
    <section className={styles.chartCard} aria-labelledby="ward-round-checks"><h2 id="ward-round-checks">{t.checksLeft}</h2><small className={styles.small}>{t.byBed}</small>
     <RoundBars rows={list.map(b=>{const p=plans.get(b.encounterId);return [nameOf(b.patientId),p&&p.phase==="ready"?toCheckToday(p).length:null] as [string,number|null];})} unread={t.planUnread}/></section>
    <section className={styles.chartCard} aria-labelledby="ward-round-score"><h2 id="ward-round-score">{t.warningScore}</h2>
     <RoundBars rows={list.map(b=>[nameOf(b.patientId),typeof b.lastNews2==="number"?b.lastNews2:null] as [string,number|null])} unread={t.nothingYet}/></section>
   </div>
  </>}
 </section>;
}

type SortKey="bed"|"patient"|"inFor"|"toCheck"|"last";
/** Drawn .cx-bar2 rows: name, a 10px track with the share of the largest value, the figure. A value that could not be read says so. */
function RoundBars({rows,unread}:{rows:[string,number|null][];unread:string}){
 const m=Math.max(1,...rows.map(r=>r[1]??0));
 return <div>{rows.map(([n,x],k)=><div className={styles.bar2} key={n+k}><span>{n}</span>
  <svg className={styles.bar2Track} aria-hidden="true" focusable="false"><rect className={styles.barFill} data-c={k%9} width={(x===null?0:Math.round(x/m*100))+"%"} height="100%"/></svg>
  <em>{x===null?<span className={styles.g}>{unread}</span>:x}</em></div>)}</div>;
}

/**
 * One patient of the ward round: the checks due today, the form of the chosen check, and telling the doctor. The command id of an entry is kept while
 * it is the same entry, so a repeat after a lost answer is not a second reading.
 */
function Bedside({lang,role,t,bed,left:leftBed,wardId,where,nameOf,heading,plan,setPlan,next,onBack,onNext,onRecorded}:{lang:Lang;role:Role;t:T;bed:WardRoundBed&{patientId:string;encounterId:string};/** The patient is no longer in this bed. */left:boolean;wardId?:string;where:string;
 nameOf:(id:string|null|undefined)=>string;heading:Heading;plan:Plan|null;setPlan:(p:Plan)=>void;next:(WardRoundBed&{patientId:string})|null;onBack:()=>void;onNext:(id:string)=>void;onRecorded?:()=>void}){
 const pid=bed.patientId,enc=bed.encounterId;
 const person=usePatientIdentities([pid.toLowerCase()])[pid.toLowerCase()];
 // "All readings" is not in the nurse drawing: shown to a nurse only with the setting m10.nurseScreens.rowExtras (default off; the
 // full chart stays in the Vital signs menu). Doctors keep it.
 const [allReadings,setAllReadings]=useState(role!=="nurse");
 useEffect(()=>{if(role!=="nurse")return;let live=true;void readNurseScreenExtras().then(x=>{if(live)setAllReadings(x.rowExtras);});return ()=>{live=false;};},[role]);
 const [kind,setKind]=useState<CheckId|null>(null);
 const [values,setValues]=useState<Values>({});
 const [errors,setErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);
 const [formMsg,setFormMsg]=useState<string|null>(null);
 const [status,setStatus]=useState("");
 /** A status that must be read, not only heard by a screen reader: what waits for a second person, a round that was not noted. */
 const [toSee,setToSee]=useState("");
 const [worry,setWorry]=useState<Shown|null>(null);
 const worryNow=useRef(worry);worryNow.current=worry;
 const [unread,setUnread]=useState(false);
 const [told,setTold]=useState<Told>("idle");
 const [saved,setSaved]=useState<Saved[]>([]);
 const [adding,setAdding]=useState(false);
 const [showTx,setShowTx]=useState(false),bloodOn=useModuleOn("M15");
 const [addKind,setAddKind]=useState("");
 const [addReason,setAddReason]=useState("");
 const [addBusy,setAddBusy]=useState(false);
 const [addMsg,setAddMsg]=useState<string|null>(null);
 const staffNow=useCurrentStaff(),obsDraft=useRef<{key:string;draft:CaptureDraft}|null>(null);
 /** The sign-in under which the open check was begun. */
 const begunUnder=useRef<string|null>(null);
 const entryDraft=useRef<{key:string;commandId:string;recordedAt:string}|null>(null);
 /** The unusual values the person was asked about, by field: pressing Save again with the same value says it is right. */
 const askedAbout=useRef<Record<string,string>>({});
 const addDraft=useRef<{key:string;commandId:string}|null>(null);
 const escalateKeys=useRef<Record<string,string>>({});
 /** One id for the round of one saved set of vital signs. */
 const roundIds=useRef<Record<string,string>>({});
 // What to tell the doctor when the hospital's limits raised no alert: the check, what was entered and why it is worrying (V1165).
 const concern=useRef<DoctorReport|null>(null);
 const mounted=useRef(false);
 const b=BEDSIDE_TEXT[lang];
 const staff=useWardStaff();
 const [chartTick,setChartTick]=useState(0);
 const chart=useStayChart(pid,enc,chartTick);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(plan)return;let live=true;void readWardChecks(call,enc).then(p=>{if(live)setPlan(p);});return()=>{live=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[enc]);
 const ready:ReadyPlan|null=plan?.phase==="ready"?plan:null;
 const shown=checksFor(role,plan);
 const zone=useFacilityProfile().timeZone;
 const made=[...(chart?.readings??[]).filter(counts).map(r=>({kind:CHART_CODES[r.code][0] as string,day:facilityDay(r.measuredAt,zone)})),...(chart?.entries?.items??[]).map(e=>({kind:e.kind as string,day:facilityDay(e.recordedAt,zone)}))];
 const done=new Set<string>([...saved.map(s=>s.kind),...madeToday(plan,made,facilityToday())]);
 const isDue=(k:CheckId)=>shown.due[k]!==undefined&&!done.has(k);
 const check=kind?checkOf(kind):null;
 // The word beside blood sugar is the unit the hospital's meters show; the chart keeps mmol/L.
 const glucoseUnit=useTriageOptions().glucoseUnit;
 const label=(k:string)=>k==="glucose_value"?(t[k]??k).replace("mmol/L",GLUCOSE_UNITS[glucoseUnit].word):t[k]??k;
 const name=nameOf(pid);

 /** "Save and next patient": set by the button that was pressed, read once the entry is saved. */
 const thenNext=useRef(false),noteTyped=useRef(false),/** The field of the blood panel that holds text not sent, or "". */bloodTyped=useRef(""),begunRound=useRef(false),formRef=useRef<HTMLFormElement|null>(null);
 const [noteFirst,setNoteFirst]=useState(false),[taskOpen,setTaskOpen]=useState(false);
 const leave=(go:()=>void)=>()=>{
  // Text that is not saved is never lost by going on: the person saves it or clears it first.
  if(noteTyped.current){setStatus(b.saveNote);document.getElementById("w_note")?.focus();return;}
  if(bloodTyped.current){setStatus(b.saveBlood);document.getElementById(bloodTyped.current)?.focus();return;}
  go();};
 const onward=()=>{if(next)onNext(next.patientId);else onBack();};
 /** The checks a nurse still has to make on this patient, the earliest first; one without a time comes last. */
 const stillDue=role!=="nurse"?[]:[...listedChecks(plan).values()].filter(c=>c.kind!=="incident"&&c.kind!=="review"&&!done.has(c.kind)&&shown.ids.includes(c.kind))
  .sort((x,y)=>(Date.parse(x.dueAt??"")||Infinity)-(Date.parse(y.dueAt??"")||Infinity)||0).map(c=>c.kind as CheckId);
 // The form to fill in is open when the patient opens: the first check that is due, else the round note. Once per patient.
 useEffect(()=>{
  if(begunRound.current||!plan||!chart||kind||adding)return;
  begunRound.current=true;
  if(noteTyped.current)return;
  if(stillDue.length)choose(stillDue[0]);else setNoteFirst(true);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[plan,chart]);
 useEffect(()=>{if(kind)formRef.current?.querySelector<HTMLElement>("input,select,textarea")?.focus();},[kind]);
 const choose=(k:CheckId)=>{begunUnder.current=observationSessionBoundary();setKind(k);setValues(initialValues(k));setErrors({});setFormMsg(null);obsDraft.current=null;entryDraft.current=null;askedAbout.current={};};
 const set=(id:string,v:string|boolean)=>{setValues(p=>({...p,[id]:v}));setErrors(e=>{const n={...e};delete n[id];return n;});};
 const summary=(k:CheckId,v:Values)=>{
  if(k==="glucose")v={...v,value:String(inChartUnits(k,v,glucoseUnit).value)+" mmol/L"};
  if(k==="fluids"){const f=fluidTotals(v);return fill(t.fluidsLine,{i:f.inMl,o:f.outMl});}
  return (checkOf(k)?.fields??[]).filter(f=>f.type==="check"?v[f.id]===true:String(v[f.id]??"").trim()!=="")
   .map(f=>label(k+"_"+f.id).replace(/ \(.*\)$/,"")+": "+(f.type==="check"?t.opt_YES:f.type==="select"?label("opt_"+v[f.id]):String(v[f.id]).trim())).join(" · ");
 };
 /** look: something needs the person's eyes on this patient (a worrying value, an alert that could not be read), so the round does not go on. */
 const recorded=(k:CheckId,v:Values,at:string,look:boolean,ids?:string[])=>{
  setSaved(s=>[{at,kind:k,line:summary(k,v),ids},...s]);
  setChartTick(n=>n+1);
  setKind(null);setValues({});setErrors({});setFormMsg(null);setStatus(t.saved);
  onRecorded?.();
  if(typeof window!=="undefined")window.scrollTo(0,0);
  if(look)return;
  if(thenNext.current){leave(onward)();return;}
  const rest=stillDue.find(x=>x!==k);
  if(rest)choose(rest);
 };
 const firstError=(e:Record<string,string>)=>{
  const f=check?.fields.find(x=>e[x.id]);if(!f||!kind)return t.required;
  const l=label(kind+"_"+f.id);
  return e[f.id]==="required"||e[f.id]==="oneAmount"?fill(t.fillIn,{f:l}):e[f.id]==="dbpBelowSbp"?t.errDbp:fill(t.looksWrong,{f:l});
 };

 const saveObservation=async(k:CheckId)=>{
  const sent=inChartUnits(k,values,glucoseUnit),obs=observationEntries(k,sent);
  if(!obs||!obs.entries.length)return;
  if(typeof navigator!=="undefined"&&!navigator.onLine){setFormMsg(t.offline);return;}
  const base=`/api/clinical/longitudinal/${encodeURIComponent(pid)}/${encodeURIComponent(enc)}`;
  const boundary=observationSessionBoundary();
  const current=()=>mounted.current&&observationSessionBoundary()===boundary;
  const key=JSON.stringify([pid,enc,k,sent]);
  // The same person after signing in again goes on with the same command ids, so no reading is recorded twice.
  const begun=obsDraft.current?.draft;
  if(begun&&begun.boundary!==boundary){const hands=await handsSince(begun.boundary,boundary,staffNow);if(!current())return;if(hands==="wait"){setFormMsg(t.uncertain);return;}if(hands==="same")begun.boundary=boundary;}
  if(!obsDraft.current||obsDraft.current.key!==key||obsDraft.current.draft.boundary!==boundary){
   const s=await read(base+"/summary");
   if(!current())return;
   if(s?.patientId!==pid||s?.encounterId!==enc||!Number.isSafeInteger(s?.data?.revision)){setFormMsg(t.verifyFailed);return;}
   obsDraft.current={key,draft:buildCaptureDraft({entries:obs.entries,context:obs.context,revision:s.data.revision,source:"MANUAL_ENTRY:WARD_ROUND",boundary,measuredAt:new Date().toISOString(),newId:()=>uuidV4()})};
  }
  const d=obsDraft.current.draft;
  const result=await sendVitalSet(d,cmd=>fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(cmd)}),current);
  if(!current())return;
  // A value held for a second person is said, whether or not the others were saved.
  const held=heldWords(d.held,lang);
  if(result==="held"){obsDraft.current=null;setFormMsg(held);return;}
  if(result!=="complete"){
   const refused=typeof result==="number"&&result!==401&&REFUSED.includes(result);
   if(refused)obsDraft.current=null;
   setFormMsg(refused?t.refused:t.uncertain);return;
  }
  // Whether the hospital's reviewed limits raised an alert for each saved value. A failed read is never "no alert".
  const alerts:AlertRead[]=await Promise.all(d.observations.map(async o=>{
   const r=await read("/api/clinical/observation-governance/alerts?observationId="+o.observationId);
   if(!r||!Array.isArray(r.items))return {observationId:o.observationId,read:"failed" as const,alert:null};
   return {observationId:o.observationId,read:"ok" as const,alert:r.items[0]??null};
  }));
  const news=k==="vitals"?newsFor(values,person):null;
  const noted=k!=="vitals"||await recordVitalRound(enc,news,roundIds.current[d.observations[0].observationId]??=uuidV4(),lang);
  if(!mounted.current)return;
  const w=worryOf({alerts,news});
  const lines=[...(w.critical.length?[t.worryCritical]:[]),...(w.newsResponse==="emergency"||w.newsResponse==="urgent"?[fill(t.worryNews,{n:String(w.newsTotal)})]:[])];
  concern.current={kind:"VITAL_SIGN",patientId:pid,encounterId:enc,subject:label("check_"+k),note:[...lines,summary(k,values)].filter(Boolean).join("\n")};
  setWorry(w.worrying?{lines,alerts:w}:null);setTold("idle");setUnread(w.unread);
  obsDraft.current=null;
  // Something still to be read about this patient keeps the round here; a held reading is not in the line of what was saved.
  const left=[held,noted?"":ROUND_NOT_NOTED[lang]].filter(Boolean).join(" ");
  recorded(k,withoutHeld(k,values,d.held),new Date().toISOString(),w.worrying||w.unread||!!left,d.observations.map(o=>o.observationId));
  if(left){setStatus(left);setToSee(left);}
 };

 const saveEntry=async(k:CheckId)=>{
  const key=JSON.stringify([enc,k,values]);
  if(!entryDraft.current||entryDraft.current.key!==key)entryDraft.current={key,commandId:uuidV4(),recordedAt:new Date().toISOString()};
  const d=entryDraft.current;
  const r=await recordWardCheckEntry(call,enc,{commandId:d.commandId,kind:k,recordedAt:d.recordedAt,values});
  if(!mounted.current)return;
  if(!r.ok){if(r.definite)entryDraft.current=null;setFormMsg(t["fail_"+r.failure]??t.fail_unavailable);return;}
  entryDraft.current=null;
  concern.current={kind:"WARD_CONCERN",patientId:pid,encounterId:enc,subject:label("check_"+k),note:[...r.entry.reasons.map(c=>reasonWords(c,lang)),summary(k,values)].filter(Boolean).join("\n")||label("check_"+k)};
  setWorry(r.entry.worrying?{lines:r.entry.reasons.map(c=>reasonWords(c,lang)),alerts:null}:null);setTold("idle");setUnread(false);
  recorded(k,values,r.entry.recordedAt,r.entry.worrying,[r.entry.entryId]);
 };

 const save=async()=>{
  if(!kind||!check||busy||check.record==="notes")return;
  const v=validateCheck(kind,inChartUnits(kind,values,glucoseUnit));
  if(!v.ok){setErrors(v.errors);setFormMsg(firstError(v.errors));return;}
  const odd=unusualFields(kind,values).filter(id=>askedAbout.current[id]!==String(values[id]));
  if(odd.length){
   for(const id of odd)askedAbout.current[id]=String(values[id]);
   setErrors(Object.fromEntries(odd.map(id=>[id,"unusual"])));setFormMsg(odd.map(id=>fill(t.unusual,{f:label(kind+"_"+id)})).join(" "));return;
  }
  setErrors({});
  setBusy(true);setFormMsg(null);setStatus("");
  try{
   // On a shared computer: what one person typed is never recorded in the name of the person who signed in after them.
   const now=observationSessionBoundary(),hands=await handsSince(begunUnder.current,now,staffNow);
   if(!mounted.current)return;
   if(hands==="other"){choose(kind);setFormMsg(t.otherPerson);return;}
   if(hands==="wait"){setFormMsg(t.uncertain);return;}
   begunUnder.current=now;
   if(check.record==="entry")await saveEntry(kind);else await saveObservation(kind);}
  catch{if(mounted.current)setFormMsg(t.uncertain);}
  finally{if(mounted.current)setBusy(false);}
 };

 const add=async()=>{
  if(addBusy)return;
  if(!ready){setAddMsg(t.addNeedsPlan);return;}
  const k=addKind as CheckId;
  if(!ADDABLE.includes(k)||reasonError(addReason)){setAddMsg(t.addChoose);return;}
  const key=JSON.stringify([enc,k,addReason.trim(),ready.version]);
  if(!addDraft.current||addDraft.current.key!==key)addDraft.current={key,commandId:uuidV4()};
  setAddBusy(true);setAddMsg(null);
  try{
   const r=await addWardCheck(call,enc,{commandId:addDraft.current.commandId,expectedVersion:ready.version,kind:k,reason:addReason});
   if(!mounted.current)return;
   if(r.ok){addDraft.current=null;setPlan(r.plan);setAdding(false);setAddKind("");setAddReason("");setStatus(t.added);choose(k);return;}
   if(r.definite)addDraft.current=null;
   setAddMsg(t["fail_"+r.failure]??t.fail_unavailable);
   if(r.failure==="conflict"||r.failure==="already"){const p=await readWardChecks(call,enc);if(mounted.current)setPlan(p);}
  }finally{if(mounted.current)setAddBusy(false);}
 };

 const tell=async()=>{
  if(!worry||told==="busy")return;
  const pending=worry.alerts?.notEscalated??[];
  const critical=worry.alerts?.critical??[];
  // The answer takes a while: it is never shown beside another check or another patient.
  const same=()=>mounted.current&&worryNow.current===worry;
  setTold("busy");
  if(!critical.length){
   // A wound, a drip line, a fall or another entry, and a reading without a hospital alert: the nurse's own report goes to the doctor.
   const report=concern.current;
   if(!report){setTold("failed");return;}
   const key="report|"+JSON.stringify(report);
   const sent=await tellTheDoctor(escalateKeys.current[key]??=uuidV4(),report);
   if(same())setTold(sent==="delivered"?"reported":sent);
   return;
  }
  let outcome:Told="done";
  for(const a of pending){
   const commandId=(escalateKeys.current[a.alertId]??=uuidV4());
   try{
    const r=await fetch(`/api/clinical/observation-governance/alerts/${encodeURIComponent(a.alertId)}/escalate`,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({commandId,version:a.version})});
    if(r.status===401||r.status===403){outcome="refused";break;}
    // No usable answer: the doctor may have been told. The alert keeps its command id for the next press.
    if(!r.ok){outcome=r.status>=500?"unsure":"failed";break;}
   }catch{outcome="unsure";break;}
  }
  if(outcome==="done"){
   // The service took the press. "Sent" is said only once the message is in an inbox.
   const ids=critical.map(a=>a.alertId),seen=[...new Set(critical.map(a=>a.observationId??""))];
   const r=await alertsReached(ids,async()=>{
    const reads=await Promise.all(seen.map(o=>read("/api/clinical/observation-governance/alerts?observationId="+encodeURIComponent(o)).catch(()=>null)));
    return reads.every(x=>Array.isArray(x?.items))?reads.flatMap(x=>x.items):null;
   });
   outcome=r.outcome==="reached"?"done":r.outcome==="kept"?"kept":"unsure";
  }
  if(same())setTold(outcome);
 };

 const H=heading;
 const listed=listedChecks(plan);
 const orders=ordersOf(plan);
 const dueNow=[...listed.values()].filter(c=>c.kind!=="incident"&&c.kind!=="review"&&!done.has(c.kind));
 const allergy=bed.allergy;
 const addOptions=ADDABLE.filter(k=>!listed.has(k));
 const addError=addReason?reasonError(addReason):null;
 // Drawn summary: the score of the last complete set of vital signs. The ward board's own score is used only when the chart has
 // none, with the same NEWS2 step (5: urgent response) as lib/triage-news.
 const read6=chart?lastScore(chart.readings,person):null;
 const scoreMissing=!!chart&&[...NEWS_CODES,...SPO2_CODES].some(c=>chart.failed.includes(c));
 const score=scoreMissing?null:read6?{n:read6.total,at:showTime(read6.at),high:read6.response==="emergency"||read6.response==="urgent"}
  :typeof bed.lastNews2==="number"?{n:bed.lastNews2,at:bed.lastNews2At?showTime(bed.lastNews2At):"—",high:bed.lastNews2>=5}:null;
 const fluids=chart?dayFluids(chart):null;
 const fluidsMissing=!!chart&&(chart.fluidChart===null||[...FLUID_IN,...FLUID_OUT].some(c=>chart.failed.includes(c)));
 const showFluids=listed.has("fluids")||(!!fluids&&(fluids.i>0||fluids.o>0));
 const rows=chart?chartRows(chart,t,lang):[];
 // What this page saved and the chart does not list yet: entries and readings until the chart is read again.
 const onChart=new Set([...(chart?.readings??[]).map(r=>r.id),...(chart?.entries?.items??[]).map(e=>e.entryId)]);
 const mine=saved.filter(s=>!s.ids?.some(id=>onChart.has(id)));

 // The last value of each vital sign, in one line above the writing field.
 const lastVitals=(()=>{
  if(!chart)return null;
  const codes=["BODY_TEMPERATURE","BP_SYSTOLIC","BP_DIASTOLIC","HEART_RATE","RESPIRATORY_RATE",...SPO2_CODES];
  if(codes.some(c=>chart.failed.includes(c)))return "failed";
  const newest=codes.flatMap(c=>{const r=chart.readings.filter(x=>x.code===c&&counts(x)).sort((x,y)=>Date.parse(y.measuredAt)-Date.parse(x.measuredAt))[0];return r?[r]:[];});
  return newest.map(r=>{const [k,f]=CHART_CODES[r.code];return (t[k+"_"+f]??r.code).replace(/ \(.*\)$/,"")+" "+r.value+(r.unit?" "+r.unit:"")+(r.code==="SPO2_ON_OXYGEN"?" ("+b.onOxygen+")":"")+" ("+showTime(r.measuredAt)+")";}).join(" · ");
 })();
 return <section className={styles.root} aria-labelledby="ward-round-patient" data-ward-round="bedside" data-patient={pid}>
  <Head as={H} id="ward-round-patient" title={name} sub={where+(ready?.admissionReason?" · "+ready.admissionReason:"")} focus>
   <button type="button" className={styles.sm} onClick={leave(onBack)}><ArrowLeft aria-hidden="true"/>{t.back}</button>
   {next&&<button type="button" className={cx(styles.sm,styles.p)} onClick={leave(onward)}><ArrowRight aria-hidden="true"/>{t.nextBed}</button>}
  </Head>

  {leftBed&&<p className={cx(styles.small,styles.msg)} role="alert" data-left-bed="">{b.leftBed}</p>}

  {role==="nurse"&&<div className={styles.card} data-ward-round-summary>
   <div className={styles.pillRow}>
    {!chart?<span className={styles.g} role="status">{b.loading}</span>
     :score?<span className={cx(styles.pill,score.high?styles.urg:score.n?styles.warn:styles.ok)} data-ward-round-score={score.n}>{fill(b.score,{n:score.n,t:score.at})+(score.high?b.tellNow:"")}</span>
     :<span className={cx(styles.pill,styles.warn)}>{scoreMissing?b.scoreUnread:chart.readings.some(r=>counts(r)&&[...NEWS_CODES,...SPO2_CODES].some(c=>c===r.code))?b.incomplete:b.noVitals}</span>}
    {fluids&&showFluids&&<span className={cx(styles.pill,fluidsMissing?styles.warn:styles.rou)} data-ward-round-fluids>{fluidsMissing?b.fluidsUnread:fill(b.fluids,{i:fluids.i,o:fluids.o,b:fluids.i-fluids.o})}</span>}
    {dueNow.map(c=>{const late=overdue(c.dueAt);return <span key={c.kind} className={cx(styles.pill,late?styles.urg:styles.warn)}>
    {c.dueAt?fill(t.dueAt,{k:label("check_"+c.kind),t:showTime(c.dueAt)}):label("check_"+c.kind)+" · "+t.due}</span>;})}</div>
   {orders.length>0&&<div className={styles.orders}><b>{t.orders}</b>{orders.map((o,i)=><div key={i} className={styles.orderRow}>{o.reason??label("check_"+o.kind)}<small className={styles.small}>{label("check_"+o.kind)}{o.dueAt?" · "+showTime(o.dueAt):""}</small></div>)}</div>}
   {/* Drawn task buttons. Transfer and Discharge open the existing bed screens on this patient; the steps and permissions stay there. */}
   <div className={cx(styles.kinds,styles.orders)}>
    <PatientTaskLink screen="M04-S05" patient={pid} encounter={enc} className={styles.sm}><ArrowLeftRight aria-hidden="true"/>{b.transfer}</PatientTaskLink>
    <PatientTaskLink screen="M04-S06" patient={pid} encounter={enc} className={styles.sm}><LogOut aria-hidden="true"/>{b.discharge}</PatientTaskLink>
    {bloodOn&&<button type="button" className={cx(styles.sm,showTx&&styles.p)} aria-expanded={showTx} onClick={()=>{/* Closing the panel empties it: with something typed and not sent it stays open and says so. */if(showTx&&bloodTyped.current){setStatus(b.saveBlood);document.getElementById(bloodTyped.current)?.focus();return;}setShowTx(v=>!v);}} data-nurse-tx-open=""><Droplet aria-hidden="true"/>{b.blood}</button>}
    <button type="button" className={cx(styles.sm,taskOpen&&styles.p)} aria-expanded={taskOpen} onClick={()=>setTaskOpen(v=>!v)} data-round-task=""><ClipboardPlus aria-hidden="true"/>{b.task}</button>
   </div>
  </div>}

  <div className={styles.card}>
   <div className={cx(styles.pill,allergy.status==="none"?styles.rou:allergy.status==="present"?styles.urg:styles.warn)}><TriangleAlert aria-hidden="true"/>{t.allergy}: {allergy.status==="present"?allergy.summary:allergy.status==="none"?t.allergyNone:allergyGapWords(allergy.why,lang)}</div>
   {worry&&<><div className={cx(styles.pill,styles.urg,styles.worry)} role="alert" data-ward-round-worry><Siren aria-hidden="true"/>{t.worrying}: {worry.lines.join(", ")}</div>{" "}
    <button type="button" className={cx(styles.sm,styles.p)} onClick={()=>void tell()} disabled={told==="busy"||told==="done"||told==="reported"||told==="kept"} aria-describedby="ward-round-tell"><Phone aria-hidden="true"/>{told==="busy"?t.telling:t.tellDoctor}</button>
    <small id="ward-round-tell" role="status" className={styles.small}>{told==="busy"?DOCTOR_REPORT_TEXT[lang].waiting:told==="done"?t.told:told==="refused"?t.tellRefused:told==="failed"?t.tellFailed:told==="reported"?DOCTOR_REPORT_TEXT[lang].delivered:told==="kept"?DOCTOR_REPORT_TEXT[lang].kept:told==="unsure"?DOCTOR_REPORT_TEXT[lang].unsure:""}</small></>}
   {unread&&<small className={styles.small} role="status">{t.alertUnread}</small>}
   <b className={styles.question} id="ward-round-checking">{t.checking}</b>
   <div className={styles.hint}>{!plan?t.loading:ready?(ready.admissionReason?fill(t.planFor,{r:ready.admissionReason}):t.planForStay):t["plan_"+plan.phase]??t.plan_unavailable}</div>
   <div className={styles.kinds} role="group" aria-labelledby="ward-round-checking">
    {shown.ids.map(k=>{const I=ICON[k];const c=checkOf(k)!;const text=label("check_"+k)+(isDue(k)?" · "+t.due:"");
     if(c.record==="notes")return <PatientTaskLink key={k} screen="M05-S02" patient={pid} encounter={enc} className={styles.sm}><I aria-hidden="true"/>{text}</PatientTaskLink>;
     return <button key={k} type="button" className={cx(styles.sm,kind===k&&styles.p)} aria-pressed={kind===k} onClick={()=>choose(k)}><I aria-hidden="true"/>{text}</button>;})}
    <button type="button" className={styles.sm} aria-expanded={adding} onClick={()=>{setAdding(a=>!a);setKind(null);setAddMsg(null);}}><Plus aria-hidden="true"/>{t.addCheck}</button>
    {role==="nurse"&&<PatientTaskLink screen="M09-S01" patient={pid} encounter={enc} className={styles.sm}><Pill aria-hidden="true"/>{t.medicines}</PatientTaskLink>}
   </div>
   {adding&&<form className={styles.addRow} onSubmit={e=>{e.preventDefault();void add();}} noValidate>
    <div className={styles.addKind}><label htmlFor="w_new" className={styles.label}><ClipboardPlus aria-hidden="true"/>{t.addKind}</label>
     <select id="w_new" className={styles.in} value={addKind} onChange={e=>{setAddKind(e.target.value);setAddMsg(null);}}><option value="">{t.choose}</option>{addOptions.map(k=><option key={k} value={k}>{label("check_"+k)}</option>)}</select></div>
    <div className={styles.addWhy}><label htmlFor="w_why" className={styles.label}><CircleHelp aria-hidden="true"/>{t.addReason} *</label>
     <input id="w_why" className={styles.in} autoComplete="off" maxLength={300} value={addReason} aria-invalid={!!addError||undefined} aria-describedby={addMsg||addError?"w_why_msg":undefined} onChange={e=>{setAddReason(e.target.value);setAddMsg(null);}}/></div>
    <button type="submit" className={cx(styles.sm,styles.p)} disabled={addBusy} aria-busy={addBusy||undefined}><Check aria-hidden="true"/>{t.addSave}</button>
    {(addMsg||addError)&&<small id="w_why_msg" className={cx(styles.small,styles.msg)} role="alert">{addMsg??t[addError!]}</small>}
   </form>}
   <span className={status&&(status===b.saveNote||status===b.saveBlood||status===toSee)?cx(styles.small,styles.msg):styles.sr} role="status">{status}</span>
  </div>

  {taskOpen&&<NurseNewTask initialWard={wardId} initialEncounter={enc} onClose={()=>setTaskOpen(false)} onSaved={m=>{setTaskOpen(false);setStatus(m);}}/>}
  {role==="nurse"&&showTx&&<NurseTransfusion patientId={pid} encounterId={enc} typed={bloodTyped}/>}

  {check&&kind&&check.record!=="notes"&&<form ref={formRef} className={styles.card} aria-labelledby="ward-round-form" aria-describedby="ward-round-patient" noValidate onSubmit={e=>{e.preventDefault();thenNext.current=false;void save();}} data-check={kind}>
   <b id="ward-round-form" className={styles.cardTitle}>{label("check_"+kind)}</b>
   <div className={styles.fields}>
    {check.fields.map(f=>{
     const id="w_"+f.id,l=label(kind+"_"+f.id),bad=!!errors[f.id];
     if(f.type==="check")return <div key={f.id} className={styles.field}><label className={styles.tick}><input type="checkbox" id={id} checked={values[f.id]===true} onChange={e=>set(f.id,e.target.checked)}/>{l}</label></div>;
     const value=String(values[f.id]??"");
     const control=f.type==="select"?<select id={id} className={styles.in} value={value} aria-invalid={bad||undefined} aria-describedby={bad&&formMsg?"w_said":undefined} aria-required={f.required||undefined} onChange={e=>set(f.id,e.target.value)}>{f.initial===undefined&&<option value="">{t.choose}</option>}{f.options!.map(o=><option key={o} value={o}>{label("opt_"+o)}</option>)}</select>
      :f.type==="area"?<textarea id={id} className={cx(styles.in,styles.area)} value={value} maxLength={f.maxLength} aria-invalid={bad||undefined} aria-describedby={bad&&formMsg?"w_said":undefined} aria-required={f.required||undefined} onChange={e=>set(f.id,e.target.value)}/>
      :<input id={id} className={styles.in} autoComplete="off" inputMode={f.type==="number"?"decimal":undefined} maxLength={f.maxLength} value={value} aria-invalid={bad||undefined} aria-describedby={bad&&formMsg?"w_said":undefined} aria-required={f.required||undefined} onChange={e=>set(f.id,e.target.value)}/>;
     return <div key={f.id} className={f.type==="area"?styles.fieldWide:styles.field}><label htmlFor={id} className={styles.label}><Pencil aria-hidden="true"/>{l}{f.required?" *":""}</label>{control}</div>;
    })}
   </div>
   {formMsg&&<small id="w_said" className={cx(styles.small,styles.msg)} role="alert">{formMsg}</small>}
   <div className={styles.formEnd}>
    <button type="button" className={styles.sm} onClick={()=>{setKind(null);setErrors({});setFormMsg(null);obsDraft.current=null;entryDraft.current=null;}} disabled={busy}><X aria-hidden="true"/>{t.cancel}</button>
    <button type="submit" className={cx(styles.sm,stillDue.some(x=>x!==kind)&&styles.p)} disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{busy?t.saving:t.save}</button>
    {/* The last check that is due: one press saves it and opens the next bed. */}
    {!stillDue.some(x=>x!==kind)&&<button type="button" className={cx(styles.sm,styles.p)} disabled={busy} data-save-next="" onClick={()=>{thenNext.current=true;void save();}}><ArrowRight aria-hidden="true"/>{next?b.saveNext:b.saveEnd}</button>}
   </div>
  </form>}

  {/* The round itself in writing: always there for the doctor; for the nurse when no check form is open. A text begun is kept on the page. */}
  {wardId&&<div hidden={!!check&&role==="nurse"}><WardRoundNote lang={lang} role={role} wardId={wardId} bedId={bed.bedId} patientId={pid} encounterId={enc} vitals={lastVitals} hasNext={!!next} ready={noteFirst} typed={noteTyped} onNext={leave(onward)} onSaved={onRecorded}/></div>}

  <div className={styles.card}>
   <b className={styles.cardTitle} id="ward-round-chart">{t.chart}</b>
   {mine.map((s,i)=><div key={i} className={styles.logRow}><div className={styles.logText}><small className={styles.small}>{showTime(s.at)} · {t.you} · {label("check_"+s.kind)}</small><div>{s.line}</div></div></div>)}
   {rows.map(r=><div key={r.key} className={styles.logRow}><div className={styles.logText}><small className={styles.small}>{showTime(r.at)} · {r.by?staffName(staff,r.by,lang):"—"} · {label("check_"+r.kind)}</small>
    <div>{r.parts.map((p,i)=><span key={i}>{i?" · ":""}{p.bad?<><s>{p.text}</s> <span className={styles.g}>({p.bad})</span></>:p.text}</span>)}</div></div></div>)}
   {!chart?<p className={styles.empty} role="status">{b.loading}</p>
    :chart.failed.length>0||chart.fluidChart===null||!chart.entries||chart.entries.more?<p className={styles.empty} role="alert">{b.partial}</p>
    :!rows.length&&!mine.length?<p className={styles.empty}>{t.nothingSaved}</p>:null}
   {allReadings&&<div className={styles.logRow}><PatientTaskLink screen="M06-S04" patient={pid} encounter={enc} className={styles.sm}><LineChart aria-hidden="true"/>{t.fullChart}</PatientTaskLink></div>}
  </div>
 </section>;
}

/**
 * The ward round as its own page (nurse menu "Ward round"; the doctor's inpatient menu): the head card with the ward choice, then WardRound.
 * Reads the same lists as the nursing home: ward occupancy, the chosen ward's board and one allergy summary per occupied bed.
 * Each read is authorised by its service; a refused read says so and a failed one offers "Try again", never an empty ward.
 */
export function WardRoundScreen({lang,role="nurse",initialWard,heading="h1"}:{lang:Lang;role?:Role;initialWard?:string|null;heading?:Heading}){
 const t=WARD_ROUND_TEXT[lang] as T;
 const [tick,setTick]=useState(0);
 const [showOffline,setShowOffline]=useState(false);
 const [wards,setWards]=useState<Read<any>|null>(null);
 const [ward,setWard]=useState<string>("");
 const [board,setBoard]=useState<Read<any>|null>(null);
 const [allergies,setAllergies]=useState<Map<string,Read<Allergy>>>(new Map());
 // The patient handed over by the screen before (work queue, Inpatients, Orders, Patient record): opened at the bed that holds them.
 const [handed,setHanded]=useState<{patient:string;ward:string|null}|null>(null);
 // Nobody handed over: the button said "Ward round", so the round begins with its first patient.
 const [begin,setBegin]=useState(false);
 useEffect(()=>{
  const a=takeActivePatient();if(!a){setBegin(true);return;}
  if(!a.encounter){setHanded({patient:a.patient,ward:null});return;}
  void bff<{patientId?:string;ward?:string}>("beds","GET","placement/"+a.encounter).then(r=>setHanded({patient:a.patient,ward:r.ok&&r.data?.patientId?.toLowerCase()===a.patient?r.data.ward??"":r.ok||r.status===404?"":null}));
 },[]);
 const get=async(url:string,key:string,signal:AbortSignal):Promise<Read<any>>=>{
  if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
  try{const r=await fetchTwice(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});return readPhase(r.status,r.body,parserFor(key));}
  catch{return {phase:"unavailable"};}
 };
 useEffect(()=>{const c=new AbortController();setWards(null);void get(SOURCES.occupancy.url,"occupancy",c.signal).then(r=>{if(c.signal.aborted)return;setWards(r);
  const rows=(hasRows(r)?r.rows??[]:[]) as {wardId:string;occupied:number}[];
  // The same ward as on Inpatients and Write handover: a nurse of another ward must not land on the first patient of a ward that is not theirs.
  setWard(w=>rows.some(x=>x.wardId===w)?w:rows.find(x=>x.wardId===initialWard?.toLowerCase())?.wardId??startWard(rows));});return()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[tick]);
 useEffect(()=>{
  setBoard(null);setAllergies(new Map());
  const url=boardUrl(ward);if(!url)return;
  const c=new AbortController();
  void get(url,"board",c.signal).then(async r=>{
   if(c.signal.aborted)return;setBoard(r);if(!hasRows(r))return;
   const ids=[...new Set(((r.rows??[]) as {patientId:string|null}[]).map(b=>b.patientId).filter((p):p is string=>validRecordId(p)))].slice(0,MAX_ALLERGY_READS);
   await readAllergies(ids,read=>setAllergies(m=>new Map([...m,...read])),c.signal);
  });
  return()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[ward,tick]);
 /** After a save: the beds are read again behind the open patient, so the list shows the new time; a failed read keeps what is shown. */
 const reread=()=>{const url=boardUrl(ward);if(!url)return;const c=new AbortController();void get(url,"board",c.signal).then(r=>{if(hasRows(r)&&wardNow.current===ward)setBoard(r);});};
 const wardNow=useRef(ward);wardNow.current=ward;
 useAutoRefresh(reread,!!board&&hasRows(board)); // a patient admitted or moved meanwhile appears by itself
 const stateText=(phase:string|undefined)=>phase==="denied"?t.denied:phase==="login"?t.login:phase==="loading"||phase===undefined?t.loading:t.unavailable;
 const failed=(phase:string|undefined)=>phase!==undefined&&phase!=="loading"&&phase!=="denied"&&phase!=="login"&&phase!=="empty";
 const wardRows=(wards&&hasRows(wards)?wards.rows??[]:[]) as {wardId:string;ward:string;name:string}[];
 const current=wardRows.find(w=>w.wardId===ward);
 // Nobody said which ward is meant (no ward chosen on this device, none given by the page, no patient handed over): the round asks, instead of
 // opening at the bedside of a patient in a ward that may be somebody else's.
 const [picked,setPicked]=useState(false),saved=readSavedWard();
 const choose=(id:string)=>{setHanded(null);setPicked(true);setWard(id);saveWard(id);};
 const askWard=begin&&!handed&&!picked&&wardRows.length>1&&!wardRows.some(w=>w.wardId===saved||w.wardId===initialWard?.toLowerCase());
 // The bed placement names the ward by its code; the occupancy list turns it into the ward to show.
 const handedWard=handed?.ward?wardRows.find(w=>w.ward===handed.ward)?.wardId??"":"";
 useEffect(()=>{if(handedWard)setWard(handedWard);},[handedWard]);
 const beds:WardRoundBed[]=useMemo(()=>((board&&hasRows(board)?board.rows??[]:[]) as {bedId:string;bed:string;room:string;patientId:string|null;encounterId:string|null;assignedAt?:string|null;lastRoundAt:string|null;lastNews2?:number|null;lastNews2At?:string|null}[])
  .map(b=>({bedId:b.bedId,bed:b.bed,room:b.room||null,patientId:b.patientId,encounterId:b.encounterId,assignedAt:b.assignedAt??null,lastRoundAt:b.lastRoundAt,lastNews2:b.lastNews2,lastNews2At:b.lastNews2At,allergy:allergyStateOf(b.patientId?allergies.get(b.patientId):undefined,lang)})),[board,allergies,lang]);
 // The drawing has no ward selector: the ward stands under the title, the other wards are chosen under "More".
 const picker=wardRows.length>1?<PageMore always lang={lang} items={wardRows.map(w=>({key:w.wardId,icon:w.wardId===ward&&!askWard?Check:Bed,label:t.ward+": "+(w.name||w.ward)+(w.wardId===ward&&!askWard?" ✓":""),onClick:()=>choose(w.wardId)}))}/>:null;
 // Drawn "Use without connection": no offline queue serves the round (the medication round refuses offline too, and bedside
 // capture keeps its draft only on this screen), so the button honestly says what still works without a connection.
 const offline=<><button type="button" className="button-secondary" aria-expanded={showOffline} aria-controls="ward-round-offline-note" onClick={()=>setShowOffline(v=>!v)} data-ward-round-offline=""><CloudOff aria-hidden="true"/>{t.useOffline}</button>
  {showOffline&&<p id="ward-round-offline-note" className={styles.empty} role="status">{t.offlineLater}</p>}</>;
 const head=<><div className={styles.offlineRow}>{offline}</div><Head as={heading} id="ward-round-title" title={t.title} sub={current&&!askWard?t.intro+" · "+(current.name||current.ward):t.intro}>{picker}</Head>{handed?.ward===""&&<p className={styles.empty} role="status">{BEDSIDE_TEXT[lang].notInBed}</p>}</>;
 const state=(phase:string|undefined,message?:string)=><section className={styles.root} aria-labelledby="ward-round-title">{head}<div className={styles.card}>
  <p className={styles.empty} role="status">{message??stateText(phase)}</p>
  {failed(phase)&&<button type="button" className={styles.sm} onClick={()=>setTick(n=>n+1)}><RotateCw aria-hidden="true"/>{t.tryAgain}</button>}</div></section>;
 return <div className={styles.screen} data-ward-round-screen>
  {!wards?state(undefined):!hasRows(wards)?state(wards.phase):!wardRows.length?state("empty",t.noWards)
   :askWard?<section className={styles.root} aria-labelledby="ward-round-title">{head}<div className={styles.card} data-ward-round-choose=""><p role="status">{lang==="fr"?"Choisissez votre service pour commencer la visite.":"Choose your ward to begin the round."}</p>
    <div className={styles.wardChoice}>{wardRows.map(w=><button key={w.wardId} type="button" className="button-secondary" onClick={()=>choose(w.wardId)}><Bed aria-hidden="true"/>{w.name||w.ward}</button>)}</div></div></section>
   :!board?state(undefined):!hasRows(board)?state(board.phase)
   :<WardRound lang={lang} role={role} heading={heading} wardId={ward} startFirst={begin} onRecorded={reread} wardLabel={current?(current.name||current.ward):undefined} beds={beds} head={head} initialPatient={handed?.patient??null}/>}
 </div>;
}

/** The registered ward round screen (M04-S08, /workforce/admissions/ward-round): in the shell language; the page passes the doctor's role for doctors. */
export function WardRoundPage({role="nurse"}:{role?:Role}){
 const [lang]=useShellLanguage();
 return <WardRoundScreen lang={lang} role={role}/>;
}
