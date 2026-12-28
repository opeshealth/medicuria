"use client";
/**
 * Reports extras (3-nurse.html, Reports): the "Priority given" chart from the signed triage cases and the
 * hospital's acuity labels, the Orders and Samples charts from the medication worklist and the laboratory
 * orders, and the shift report print/export. The shift report prints through the one print engine;
 * export is a spreadsheet file of the same figures the dashboard already counted — nothing is fetched for the export
 * that is not already on the page, and a figure with no read behind it stays "—".
 */
import {usePriorityRight} from "../../../lib/triage/priority-names";
import {DateInput} from "../../ui/DateInput";
import {useEffect,useMemo,useState} from "react";
import {FileSpreadsheet} from "lucide-react";
import {medicationCall} from "../../../lib/medication/client";
import {medicationCall as doseCall} from "../../../lib/dose-administration/client";
import {bff} from "../../../lib/clinical-bff";
import {nursingCall} from "../../../lib/nursing/client";
import {stateLabel} from "../../../lib/clinical/server-message";
import {useSignedCases} from "../../triage/SignedPatients";
import {Bars,Ring,type ChartRow} from "./NurseCharts";
import {ChartCard} from "../../nursing/NurseKit";
import {NursePaperButton,type NurseSheet} from "../../nursing/NursePrintSheet";
import {docFromReport} from "../../print/print-adapters";
import {downloadCsv} from "../office/ReceptionOutputs";
import {workflowText} from "../office/ReceptionWorkflows";
import {facilityToday} from "../../../lib/facility-profile";
import {whyUnread,type Unread} from "../../../lib/dashboards/nurse.mjs";
import {inDayCount,notGivenCounts,priorityCounts} from "../../../lib/dashboards/nurse-day.mjs";
import {dayWord} from "../../reports/report-model";
import {addDays,isDay} from "../../statistics/periods";
import {MORE_TEXT} from "./NurseMorePages";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
/** The words for a part that was not read, by its reason (signed out, not part of the role, switched off, not answered). */
type Why=(why:Unread)=>string;
const str=(v:unknown)=>typeof v==="string"?v:"";
const list=(v:unknown):Json[]=>Array.isArray(v)?v.filter((x):x is Json=>!!x&&typeof x==="object"):[];
type Label={code:string;labelEn:string;labelFr:string};

/** "Priority given": signed triage cases by the priority the service recorded, named by the acuity labels. */
export function PriorityGivenChart({lang}:{lang:Lang}){
 const d=DAY_TEXT[lang];
 const signed=useSignedCases(true,true);
 const [labels,setLabels]=useState<Label[]|null>(null);
 const [labelsFailed,setLabelsFailed]=useState(false);
 const may=usePriorityRight();// known once the signed cases were read; without the right the recorded codes are shown
 useEffect(()=>{let live=true;
  if(may===undefined)return;
  if(!may){setLabelsFailed(true);return;}
  void fetch("/api/clinical/triage/acuity-labels",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}})
   .then(async r=>{if(!live)return;if(r.status!==200){setLabelsFailed(true);return;}const v=await r.json() as {active?:{labels?:Label[]}|null};setLabels(Array.isArray(v.active?.labels)?v.active.labels:null);if(!Array.isArray(v.active?.labels))setLabelsFailed(true);})
   .catch(()=>{if(live)setLabelsFailed(true);});
  return()=>{live=false;};},[may]);
 const rows:ChartRow[]=useMemo(()=>{
  if(signed.read?.state!=="ready")return [];
  return priorityCounts(signed.read.rows,labels??[],lang) as ChartRow[];
 },[signed.read,labels,lang]);
 // The counts come from the signed cases. A hospital without approved priority names (or a failed read of them) sees the recorded codes, not an empty card.
 if(signed.read===null||signed.read.state==="ready"&&labels===null&&!labelsFailed)return <p role="status">{d.reading}</p>;
 if(signed.read.state!=="ready")return <p role="status">{signed.read.state==="hidden"?d.signedDenied:d.signedUnread}</p>;
 return <Bars rows={rows} empty={d.noPriority}/>;
}

/** "Orders" and "Samples" charts of the Orders and samples tab, from the two lists the nurse already reads. */
export function OrdersSamplesCharts({lang,titleOrders,titleSamples,empty,failed,again=0}:{lang:Lang;titleOrders:string;titleSamples:string;empty:string;failed:Why;again?:number}){
 const d=DAY_TEXT[lang];
 const [orders,setOrders]=useState<ChartRow[]|null|Unread>(null);
 const [samples,setSamples]=useState<ChartRow[]|null|Unread>(null);
 useEffect(()=>{let live=true;
  void medicationCall<{items:Json[]}>("GET","worklist").then(r=>{
   if(!live)return;
   if(!r.ok||!Array.isArray(r.data.items)){setOrders(whyUnread(r));return;}
   const counts=new Map<string,number>();
   for(const x of r.data.items){const k=stateLabel(str(x.status),lang);counts.set(k,(counts.get(k)??0)+1);}
   setOrders([...counts.entries()].sort((a,b)=>b[1]-a[1]) as ChartRow[]);});
  void bff<{orders?:unknown}>("lab","GET","orders").then(r=>{
   if(!live)return;
   if(!r.ok){setSamples(whyUnread(r));return;}
   const counts=new Map<string,number>();
   for(const x of list(r.data.orders)){const k=stateLabel(str(x.status),lang);counts.set(k,(counts.get(k)??0)+1);}
   setSamples([...counts.entries()].sort((a,b)=>b[1]-a[1]) as ChartRow[]);});
  return()=>{live=false;};},[lang,again]);
 return <>
  <ChartCard title={titleOrders}>{orders===null||typeof orders==="string"?<p role="status">{orders?failed(orders):d.reading}</p>:<Ring rows={orders} label={titleOrders} empty={empty}/>}</ChartCard>
  <ChartCard title={titleSamples}>{samples===null||typeof samples==="string"?<p role="status">{samples?failed(samples):d.reading}</p>:<Bars rows={samples} empty={empty}/>}</ChartCard>
 </>;
}

/** The figures of the drawn "Shift nursing report", in the drawn order, with their words in both languages. */
const SHIFT_TEXT={
 en:{title:"Shift nursing report",figure:"Figure",value:"Value",nurse:"Nurse",head:"Head of department",
  arrivals:"Arrivals",triaged:"Triaged",given:"Doses given",doses:"Doses total",REFUSED:"Doses refused",OMITTED:"Doses missed",HELD:"Doses held",vitals:"Vital signs due",inpatients:"Inpatients",samples:"Samples sent",
  byState:"Arrivals by state",state:"State",patients:"Patients",givenDays:"Doses given, last 7 days",day:"Day",unread:"Not every day could be read. This does not mean no dose was given."},
 fr:{title:"Rapport de service infirmier",figure:"Indicateur",value:"Valeur",nurse:"Infirmier(ère)",head:"Chef de service",
  arrivals:"Arrivées",triaged:"Triés",given:"Doses données",doses:"Total des doses",REFUSED:"Doses refusées",OMITTED:"Doses manquées",HELD:"Doses suspendues",vitals:"Constantes à prendre",inpatients:"Hospitalisés",samples:"Prélèvements envoyés",
  byState:"Arrivées par état",state:"État",patients:"Patients",givenDays:"Doses données, 7 derniers jours",day:"Jour",unread:"Tous les jours n’ont pas pu être lus. Cela ne signifie pas qu’aucune dose n’a été donnée."},
} as const;
/** The last three are on the paper only when such a dose was recorded: the next shift must know that a patient did not take it. */
export type ShiftFigure="arrivals"|"triaged"|"given"|"doses"|"vitals"|"inpatients"|"samples"|"REFUSED"|"OMITTED"|"HELD";
/** figure: one of the drawn figures, named here in the language of the paper. A row without one keeps the words the page gives it. */
export type ShiftRow={figure?:ShiftFigure;label?:string;value:string|number};
/** The report on paper: the period, its seven figures, then the two counts the page draws from the same reads, each with its table, and the two signatures. */
export function shiftReport(l:Lang,x:{day:string;place:string|null;rows:ShiftRow[];arrivals:ChartRow[]|null;dosesByDay:{day:string;given:number|null}[]|null}){
 const t=SHIFT_TEXT[l],days=x.dosesByDay??[];
 return docFromReport({title:t.title,period:dayWord(x.day,l,{day:"numeric",month:"long",year:"numeric"}),filters:x.place?[x.place]:undefined,
  tables:[{columns:[{label:t.figure,width:70},{label:t.value,align:"right"}],rows:x.rows.map(r=>[r.figure?t[r.figure]:r.label,r.value])}],
  charts:[...(x.arrivals?.length?[{title:t.byState,columns:[t.state,t.patients] as [string,string],points:x.arrivals.map(([label,n])=>({label,value:Number(n)}))}]:[]),
   ...(days.some(d=>d.given!==null)?[{title:t.givenDays,columns:[t.day,t.given] as [string,string],points:days.map(d=>({label:dayWord(d.day,l,{day:"numeric",month:"short"}),value:d.given}))}]:[])],
  notes:days.some(d=>d.given===null)?[t.unread]:undefined,signs:[{label:t.nurse},{label:t.head}]});
}
/** Print shift report and Export to Excel (the same seven figures), from what the page already counted. */
export function ShiftReportActions({lang,rows,day,place,arrivals,dosesByDay}:{lang:Lang;rows:ShiftRow[];/** The chosen day, YYYY-MM-DD. */day:string;place:string|null;arrivals:(l:Lang)=>ChartRow[]|null;dosesByDay:{day:string;given:number|null}[]|null}){
 const w=MORE_TEXT[lang];
 const [msg,setMsg]=useState("");
 const save=()=>{const x=SHIFT_TEXT[lang],sheet:NurseSheet={title:x.title,file:"shift-report-"+day,head:[x.figure,x.value],rows:rows.map(r=>[r.figure?x[r.figure]:r.label??"—",String(r.value)])};
  downloadCsv(sheet);setMsg(workflowText(lang).exported);};
 return <>
  <NursePaperButton label={w.printShift} make={l=>shiftReport(l,{day,place,rows,arrivals:arrivals(l),dosesByDay})} lang={lang} doc="nurse-shift-report" documentRef={"nurse-shift-report-"+facilityToday()} primary onExport={save}/>
  <button type="button" className="button-secondary" onClick={save} data-nurse-shift-export="">
   <FileSpreadsheet aria-hidden="true"/>{w.exportExcel}</button>
  <span role="status" aria-live="polite" className="visually-hidden">{msg}</span>
 </>;
}

/** 3-nurse.html Reports > Ward "Care plans": the facility's care plans counted by status (GET care-plan-counts, counts only). A failed read says so. */
export function CarePlansChart({lang,label,empty,failed,again=0}:{lang:Lang;label:string;empty:string;failed:Why;again?:number}){
 const [rows,setRows]=useState<ChartRow[]|null|Unread>(null);
 useEffect(()=>{let live=true;
  void nursingCall("GET","care-plan-counts").then(r=>{
   if(!live)return;
   const v=r.ok?(r.data as {counts?:unknown}).counts:null;
   if(!Array.isArray(v)){setRows(whyUnread(r));return;}
   setRows(v.filter((x):x is Json=>!!x&&typeof x==="object").map(x=>[stateLabel(str(x.status),lang),Number(x.count)||0] as ChartRow).filter(x=>(x[1] as number)>0));});
  return()=>{live=false;};},[lang,again]);
 if(rows===null)return <p role="status">{DAY_TEXT[lang].reading}</p>;
 if(typeof rows==="string")return <p role="status">{failed(rows)}</p>;
 return <Ring rows={rows} label={label} empty={empty}/>;
}

/* ---------- 3-nurse.html: the day chooser ("Today, 4 Dec 2026") and the day figures of Reports ---------- */
const DAY_TEXT={
 en:{reading:"Reading…",signedDenied:"Your role cannot see the signed assessments.",signedUnread:"The signed assessments could not be read. This does not mean there are none.",noPriority:"No priority given yet.",choose:"Choose the day",today:"Today",given:"given",of:"of",byRoute:"Doses by route",noDoses:"No dose recorded on this day.",noneGiven:"No dose given on this day.",notGiven:"Recorded, not given",REFUSED:"Refused",OMITTED:"Missed",HELD:"Held",unspecified:"Route not recorded",
  dayNote:"Arrivals and triaged count the patients still in the triage lists for this day. Samples sent count the samples waiting at the laboratory now (today only)."},
 fr:{reading:"Lecture…",signedDenied:"Votre rôle ne permet pas de voir les évaluations signées.",signedUnread:"Les évaluations signées n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a pas.",noPriority:"Aucune priorité attribuée pour l’instant.",choose:"Choisir le jour",today:"Aujourd’hui",given:"données",of:"sur",byRoute:"Doses par voie",noDoses:"Aucune dose enregistrée ce jour.",noneGiven:"Aucune dose donnée ce jour.",notGiven:"Enregistrées, non données",REFUSED:"Refusées",OMITTED:"Manquées",HELD:"Suspendues",unspecified:"Voie non renseignée",
  dayNote:"Les arrivées et les triés comptent les patients encore dans les listes de triage pour ce jour. Les prélèvements envoyés comptent ceux en attente au laboratoire maintenant (aujourd’hui seulement)."},
} as const;
export const dayText=(lang:Lang)=>DAY_TEXT[lang];

/** The hospital day as YYYY-MM-DD and its bounds (UTC instants) in the hospital time zone. */
export function dayBounds(day:string,instant:(day:string,hhmm:string)=>string|null):{from:string;to:string}|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const [y,m,dd]=day.split("-").map(Number);const next=new Date(Date.UTC(y,m-1,dd+1)).toISOString().slice(0,10);
 const from=instant(day,"00:00"),to=instant(next,"00:00");
 return from&&to?{from,to}:null;
}

/** "Today, 4 Dec 2026" button: a native date field, never after today. */
export function NurseDayPicker({lang,day,today,onDay,label}:{lang:Lang;day:string;today:string;onDay:(d:string)=>void;label:string}){
 const d=DAY_TEXT[lang];
 return <label className="button-secondary" data-nurse-day-picker="">
  <span>{day===today?d.today+", ":""}{label}</span>
  <DateInput type="date" aria-label={d.choose} value={day} max={today} onChange={e=>{const v=e.target.value;if(/^\d{4}-\d{2}-\d{2}$/.test(v)&&v<=today)onDay(v);}}/>
 </label>;
}

export type DayFigure={value?:number;failed?:boolean;why?:Unread;loading?:boolean};
export type DayFigures={arrivals:DayFigure;triaged:DayFigure;given:DayFigure&{of?:number};samples:DayFigure;byRoute:ChartRow[]|null|Unread;/** Doses recorded as refused, missed or held that day: never counted as given. */notGiven:ChartRow[];/** The same counts as rows of the shift report. */notGivenRows:ShiftRow[]};

/**
 * The four day figures of Reports and the "Doses by route" chart for one hospital day. Doses come from the M09 day summary
 * (GET daySummary?from&to, counts by outcome and route); arrivals and triaged from the triage lists the nurse already reads
 * (queue rows and signed assessments that arrived that day); samples sent from the laboratory orders now collected (today only).
 */
export function useNurseDayFigures(lang:Lang,day:string,today:string,instant:(day:string,hhmm:string)=>string|null,queue:{caseId:string;arrivedAt:string|null}[]|null|"failed",dueNow:number|null,enabled:boolean,again=0):DayFigures{
 const signed=useSignedCases(enabled,true),reload=signed.reload;
 // "Try again" on the page (again counts the presses) reads every figure anew, the signed cases included.
 useEffect(()=>{if(enabled&&again)void reload();},[enabled,again,reload]);
 const [doses,setDoses]=useState<{given:number;byRoute:Record<string,number>;notGiven:ReturnType<typeof notGivenCounts>}|null|Unread>(null);
 const [samples,setSamples]=useState<number|null|Unread>(null);
 const b=dayBounds(day,instant);
 const from=b?.from??"",to=b?.to??"";
 useEffect(()=>{if(!enabled)return;let live=true;setDoses(null);
  if(!from){setDoses("unavailable");return;}
  void doseCall<{given?:unknown;byRoute?:unknown;byOutcome?:unknown}>("GET","daySummary?from="+encodeURIComponent(from)+"&to="+encodeURIComponent(to)).then(r=>{
   if(!live)return;
   if(!r.ok||typeof r.data.given!=="number"||!r.data.byRoute||typeof r.data.byRoute!=="object"){setDoses(whyUnread(r));return;}
   const routes:Record<string,number>={};for(const [k,v] of Object.entries(r.data.byRoute as Record<string,unknown>))if(typeof v==="number")routes[k]=v;
   setDoses({given:r.data.given,byRoute:routes,notGiven:notGivenCounts(r.data.byOutcome)});});
  return()=>{live=false;};},[from,to,enabled,again]);
 useEffect(()=>{if(!enabled)return;let live=true;setSamples(null);
  if(day!==today)return;
  void bff<{orders?:unknown}>("lab","GET","orders").then(r=>{if(!live)return;
   setSamples(r.ok?list(r.data.orders).filter(o=>str(o.status)==="COLLECTED").length:whyUnread(r));});
  return()=>{live=false;};},[day,today,enabled,again]);
 const sRows=signed.read?.state==="ready"?signed.read.rows:null;
 // No day limits (the hospital time zone is not known): the count is not known either. It used to read 0.
 const triaged=sRows?inDayCount(sRows,from,to):null,arrivals=sRows&&Array.isArray(queue)?inDayCount([...sRows,...queue],from,to):null;
 const signedFailed=!from||!!signed.read&&signed.read.state!=="ready";
 const d=DAY_TEXT[lang];
 return {
  arrivals:arrivals!==null?{value:arrivals}:{failed:signedFailed||queue==="failed",loading:!signedFailed&&queue!=="failed"},
  triaged:triaged!==null?{value:triaged}:{failed:signedFailed,loading:!signedFailed},
  given:doses===null?{loading:true}:typeof doses==="string"?{failed:true,why:doses}:{value:doses.given,of:day===today&&dueNow!==null?doses.given+dueNow:undefined},
  samples:day!==today?{}:samples===null?{loading:true}:typeof samples==="string"?{failed:true,why:samples}:{value:samples},
  byRoute:doses===null?null:typeof doses==="string"?doses:Object.entries(doses.byRoute).sort((x,y)=>y[1]-x[1]).map(([k,v])=>[k==="UNSPECIFIED"?d.unspecified:stateLabel(k,lang),v] as ChartRow),
  notGiven:doses===null||typeof doses==="string"?[]:doses.notGiven.map(([k,v])=>[d[k],v] as ChartRow),
  notGivenRows:doses===null||typeof doses==="string"?[]:doses.notGiven.map(([k,v])=>({figure:k,value:v})),
 };
}

/** Doses given on each of the seven days up to the chosen one: the same day summary, asked once for each day. null: that day was not read. */
export function useDosesByDay(day:string,instant:(day:string,hhmm:string)=>string|null,enabled:boolean,again=0):{day:string;given:number|null}[]|null{
 const [read,setRead]=useState<{key:string;rows:{day:string;given:number|null}[]}|null>(null);
 // The key changes with the day and with the hospital time zone, and not on every drawing of the page.
 const days=isDay(day)?Array.from({length:7},(_,i)=>addDays(day,i-6)):[],key=days.map(d=>{const b=dayBounds(d,instant);return d+"|"+(b?.from??"")+"|"+(b?.to??"");}).join(",");
 useEffect(()=>{if(!enabled||!key)return;let live=true;
  void Promise.all(key.split(",").map(async x=>{const [d,from,to]=x.split("|");if(!from||!to)return {day:d,given:null};
   const r=await doseCall<{given?:unknown}>("GET","daySummary?from="+encodeURIComponent(from)+"&to="+encodeURIComponent(to));
   return {day:d,given:r.ok&&typeof r.data.given==="number"?r.data.given:null};})).then(rows=>{if(live)setRead({key,rows});});
  return()=>{live=false;};},[key,enabled,again]);
 return read&&read.key===key?read.rows:null;
}

/** "Doses by route" (Reports > Medicines), from the day figures: the doses given, then in words the ones refused, missed or held. */
export function DosesByRouteChart({lang,rows,notGiven,failed}:{lang:Lang;rows:ChartRow[]|null|Unread;notGiven:ChartRow[];failed:Why}){
 const d=DAY_TEXT[lang];
 if(rows===null)return <p role="status">{d.reading}</p>;
 if(typeof rows==="string")return <p role="status">{failed(rows)}</p>;
 return <><Bars rows={rows} empty={notGiven.length?d.noneGiven:d.noDoses}/>{notGiven.length>0&&<p data-nurse-not-given="">{d.notGiven}{lang==="fr"?" : ":": "}{notGiven.map(([k,v])=>k+" "+v).join(" · ")}</p>}</>;
}

const FLUID_TEXT={en:{title:"Fluids in, mL",none:"No fluid intake recorded on this day.",total:"Total in",out:"out",balance:"balance"},
 fr:{title:"Entrées de liquides, mL",none:"Aucun apport hydrique enregistré ce jour.",total:"Total des apports",out:"sorties",balance:"bilan"}} as const;
export const fluidText=(lang:Lang)=>FLUID_TEXT[lang];
type FluidDay={inMl:number;outMl:number;rows:ChartRow[]};
/**
 * "Fluids in, mL" (Reports > Ward): facility intake for the chosen hospital day, from clinical-core GET /adt/fluid-balance/totals
 * (beds proxy fluid-totals/<fromMs>/<toMs>). Entries marked entered in error are left out by the server. Shown in four 6-hour blocks
 * counted from the start of the hospital day, so no time zone arithmetic happens here.
 */
export function useFluidDay(day:string,instant:(day:string,hhmm:string)=>string|null,enabled:boolean,again=0):FluidDay|null|Unread{
 const b=dayBounds(day,instant);const from=b?.from??"",to=b?.to??"";
 const [v,setV]=useState<FluidDay|null|Unread>(null);
 useEffect(()=>{if(!enabled)return;let live=true;setV(null);
  const f=Date.parse(from),t=Date.parse(to);if(!from||!Number.isFinite(f)||!Number.isFinite(t)){setV("unavailable");return;}
  void bff<{inMl?:unknown;outMl?:unknown;hours?:unknown}>("beds","GET","fluid-totals/"+f+"/"+t).then(r=>{if(!live)return;
   if(!r.ok||typeof r.data.inMl!=="number"||typeof r.data.outMl!=="number"||!Array.isArray(r.data.hours)){setV(whyUnread(r));return;}
   const blocks=[0,0,0,0];
   for(const h of r.data.hours as {hourStart?:unknown;inMl?:unknown}[]){const at=Date.parse(String(h.hourStart));if(!Number.isFinite(at)||typeof h.inMl!=="number")continue;
    const i=Math.floor((at-f)/(6*3600_000));if(i>=0&&i<4)blocks[i]+=h.inMl;}
   const lab=(i:number)=>String(i*6).padStart(2,"0")+"–"+String(i*6+6).padStart(2,"0");
   setV({inMl:r.data.inMl,outMl:r.data.outMl,rows:blocks.map((n,i)=>[lab(i),n] as ChartRow)});});
  return()=>{live=false;};},[from,to,enabled,again]);
 return v;
}
export function FluidsInChart({lang,v,failed}:{lang:Lang;v:FluidDay|null|Unread;failed:Why}){
 const d=FLUID_TEXT[lang];
 if(v===null)return <p role="status">{DAY_TEXT[lang].reading}</p>;
 if(typeof v==="string")return <p role="status">{failed(v)}</p>;
 return <><Bars rows={v.inMl>0?v.rows:[]} empty={d.none}/><p>{d.total}: {v.inMl} mL · {d.out}: {v.outMl} mL · {d.balance}: {v.inMl-v.outMl} mL</p></>;
}
