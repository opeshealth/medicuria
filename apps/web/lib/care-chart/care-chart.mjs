/**
 * Patient care chart: pure helpers that turn the answers of the existing read routes into one chronological record of what was
 * given or done to a patient. No clinical threshold, dose rule or interpretation lives here: values are shown as recorded.
 * Sources: medication administration record (dose administration BFF), measurements (longitudinal read), nursing tasks (nursing BFF)
 * and blood units (blood bank BFF). Each source is merged on its own, so one failing source never hides another.
 */

/** Readable page address. The patient is handed over in memory, never in the address. */
export const CARE_CHART_PATH="/workforce/patients/care-chart";
export const KINDS=Object.freeze(["medication","observation","nursing","transfusion","other"]);
export const PERIODS=Object.freeze(["visit","24h","72h","7d"]);
export const STATUSES=Object.freeze(["given","held","refused","omitted","missed","recorded","verified","done","not_done","issued"]);
/** At most this many visits are read for a period, so a long history cannot flood the services. */
export const MAX_ENCOUNTERS=4;
/** At most this many nursing tasks are opened to find who did them and when. */
export const MAX_TASK_DETAILS=30;
/** At most this many blood units are traced. */
export const MAX_UNIT_TRACES=10;

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPEN_STAGES=new Set(["ACTIVE","DISCHARGE_PLANNED"]);
const HOUR=3600e3;
const str=v=>typeof v==="string"&&v.trim()?v.trim():"";
const time=v=>{const t=Date.parse(typeof v==="string"?v:"");return Number.isFinite(t)?t:null;};
const same=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();

/** The codes the observation capture and triage forms record, with their names. Units and values always come from the record. */
export const OBSERVATION_CODES=Object.freeze([
 {code:"BODY_TEMPERATURE",en:"Temperature",fr:"Température"},
 {code:"HEART_RATE",en:"Pulse",fr:"Pouls"},
 {code:"BP_SYSTOLIC",en:"Blood pressure, systolic",fr:"Pression artérielle systolique"},
 {code:"BP_DIASTOLIC",en:"Blood pressure, diastolic",fr:"Pression artérielle diastolique"},
 {code:"RESPIRATORY_RATE",en:"Respiratory rate",fr:"Fréquence respiratoire"},
 {code:"SPO2_ROOM_AIR",en:"SpO2 on room air",fr:"SpO2 à l’air ambiant"},
 {code:"SPO2_ON_OXYGEN",en:"SpO2 on oxygen",fr:"SpO2 sous oxygène"},
 {code:"SPO2",en:"Oxygen saturation (SpO2)",fr:"Saturation en oxygène (SpO2)"},
 {code:"OXYGEN_FLOW_RATE",en:"Oxygen flow rate",fr:"Débit d’oxygène"},
 {code:"PAIN_SCORE",en:"Pain score",fr:"Score de douleur"},
 {code:"GCS_TOTAL",en:"Glasgow Coma Scale",fr:"Score de Glasgow"},
 {code:"AVPU",en:"Consciousness (AVPU)",fr:"Conscience (AVPU)"},
 {code:"BLOOD_GLUCOSE",en:"Blood glucose",fr:"Glycémie"},
 {code:"BODY_WEIGHT",en:"Weight",fr:"Poids"},
 {code:"BODY_HEIGHT",en:"Height",fr:"Taille"}
]);
const CODE_ORDER=new Map(OBSERVATION_CODES.map((c,i)=>[c.code,i]));
export function measurementName(code,lang){const known=OBSERVATION_CODES.find(c=>c.code===code);return known?known[lang==="fr"?"fr":"en"]:String(code??"");}

// ---- visits and periods ----

/** The visit shown first: the open one (an admission in progress), otherwise the most recent. */
export function currentEncounter(rows){
 if(!Array.isArray(rows)||!rows.length)return null;
 const recent=(a,b)=>(time(b.startedAt)??time(b.updatedAt)??0)-(time(a.startedAt)??time(a.updatedAt)??0);
 const open=rows.filter(r=>OPEN_STAGES.has(r.stage)).sort(recent);
 return open[0]??[...rows].sort(recent)[0]??null;
}
export function defaultPeriod(current){return current?"visit":"7d";}
/** The time window of a period, in milliseconds. "visit" runs from the start of the current visit; null when it cannot be known. */
export function periodWindow(period,now,current){
 if(period==="visit"){if(!current)return null;const from=time(current.startedAt)??time(current.updatedAt);return from===null?null:{from,to:now};}
 const hours={"24h":24,"72h":72,"7d":168}[period];
 return hours?{from:now-hours*HOUR,to:now}:null;
}
/** The visits whose records are read for a period, most recent first. */
export function encountersToRead(rows,period,window,current){
 if(period==="visit")return current&&UUID.test(current.encounterId)?[current.encounterId]:[];
 if(!Array.isArray(rows)||!window)return [];
 const touched=rows.filter(r=>UUID.test(r.encounterId)&&(OPEN_STAGES.has(r.stage)||(time(r.updatedAt)??0)>=window.from));
 touched.sort((a,b)=>(OPEN_STAGES.has(b.stage)?1:0)-(OPEN_STAGES.has(a.stage)?1:0)||(time(b.updatedAt)??0)-(time(a.updatedAt)??0));
 return touched.slice(0,MAX_ENCOUNTERS).map(r=>r.encounterId);
}

// ---- sources ----

const amountOf=(value,unit)=>[str(value),str(unit)].filter(Boolean).join(" ");
const MAR_OUTCOMES={ADMINISTERED:"given",HELD:"held",REFUSED:"refused",OMITTED:"omitted"};

/** Doses recorded on the medication administration record, and doses whose time passed with nothing recorded (missed). Null when the answer is not about this patient. */
export function medicationEntries(body,patient){
 if(!body||typeof body!=="object"||!same(body.patientId,patient)||!Array.isArray(body.doses))return null;
 const out=[];
 for(const d of body.doses){
  if(!d||!UUID.test(d.doseId))continue;
  const rec=d.record&&typeof d.record==="object"?d.record:null;
  const title=str(d.medicationDisplay)||str(rec?.medicationDisplay)||str(d.medication?.code)||str(rec?.medicationCode);
  // An entry taken back is not a dose given: it keeps its line and says so.
  const status=rec?(MAR_OUTCOMES[rec.outcome]&&rec.enteredInError===true?"taken_back":MAR_OUTCOMES[rec.outcome]):null;
  if(rec&&status&&time(rec.occurredAt)!==null){
   out.push({key:"med:"+d.doseId,kind:"medication",status,title,at:rec.occurredAt,timeKind:"done",
    amount:amountOf(rec.doseValue,rec.doseUnitCode),route:str(rec.routeCode),site:str(rec.siteCode),actor:UUID.test(rec.actorId??"")?rec.actorId:null,
    reason:str(rec.reasonCode)||str(rec.lateReasonCode),late:rec.entryMode==="LATE"&&rec.givenLate!==true,givenLate:rec.givenLate===true,encounter:null,scheduledAt:str(d.scheduledAt)||null});
  }else if(!rec&&d.late===true&&time(d.scheduledAt)!==null){
   out.push({key:"med:"+d.doseId,kind:"medication",status:"missed",title,at:d.scheduledAt,timeKind:"scheduled",
    amount:amountOf(d.doseValue,d.unit?.code),route:str(d.route?.code),site:"",actor:null,reason:"",late:false,encounter:null,scheduledAt:d.scheduledAt});
  }
 }
 return out;
}

const validValue=r=>r&&UUID.test(r.id)&&str(r.code)&&typeof r.value==="string"&&typeof r.unit==="string"&&time(r.measuredAt)!==null&&str(r.status);
/** Measurements of one visit: values taken at the same moment become one entry. */
export function observationEntries(rows,encounter){
 const values=(Array.isArray(rows)?rows:[]).filter(validValue).map(r=>({id:r.id,code:r.code,value:r.value,unit:r.unit,measuredAt:r.measuredAt,status:r.status,interpretation:str(r.interpretation)||null,sourceType:str(r.sourceType)||null,encounter}));
 const sets=new Map();
 for(const v of values){const list=sets.get(v.measuredAt);if(list)list.push(v);else sets.set(v.measuredAt,[v]);}
 const entries=[...sets.entries()].map(([at,items])=>{
  items.sort((a,b)=>(CODE_ORDER.get(a.code)??99)-(CODE_ORDER.get(b.code)??99)||a.code.localeCompare(b.code));
  return {key:"obs:"+encounter+":"+at,kind:"observation",status:items.every(i=>i.status==="VERIFIED")?"verified":"recorded",title:"",at,timeKind:"done",
   items,amount:"",route:"",site:"",actor:null,reason:"",late:false,encounter};
 });
 return {entries,values};
}

const DONE_TASK={PERFORMED:["done","PERFORMED"],REVIEWED:["verified","VERIFIED"],NOT_DONE:["not_done","NOT_DONE"]};
const taskOf=(t,patient)=>t&&UUID.test(t.taskId)&&same(t.patientId,patient);
/** The tasks whose own record is read to find who did them and when. */
export function tasksNeedingDetail(tasks,patient){
 return (Array.isArray(tasks)?tasks:[]).filter(t=>taskOf(t,patient)&&DONE_TASK[t.status]).map(t=>t.taskId).slice(0,MAX_TASK_DETAILS);
}
/** Nursing care done, not done, or overdue with nothing recorded. */
export function nursingEntries(tasks,details,patient){
 const out=[];
 for(const t of Array.isArray(tasks)?tasks:[]){
  if(!taskOf(t,patient))continue;
  const base={key:"task:"+t.taskId,kind:"nursing",title:str(t.categoryDisplay),detail:str(t.description),amount:"",route:"",site:"",late:false,encounter:str(t.encounterId)||null};
  const done=DONE_TASK[t.status];
  if(done){
   const events=Array.isArray(details?.[t.taskId]?.events)?details[t.taskId].events:[];
   const ev=[...events].reverse().find(e=>e&&e.type===done[1]&&time(e.at)!==null);
   if(ev)out.push({...base,status:done[0],at:ev.at,timeKind:"done",actor:UUID.test(ev.actorId??"")?ev.actorId:null,reason:str(ev.reasonCode)});
   else if(time(t.dueAt)!==null)out.push({...base,status:done[0],at:t.dueAt,timeKind:"due",actor:null,reason:""});
  }else if((t.status==="PLANNED"||t.status==="ASSIGNED")&&t.overdue===true&&time(t.dueAt)!==null){
   out.push({...base,status:"missed",at:t.dueAt,timeKind:"due",actor:null,reason:""});
  }
 }
 return out;
}

/** Blood units reserved for this patient that were issued or given. */
export function patientUnits(units,patient){
 return (Array.isArray(units)?units:[]).filter(u=>u&&UUID.test(u.unitId)&&same(u.reservation?.patientRef,patient)&&(u.state==="ADMINISTERED"||u.state==="ISSUED"));
}
/** Transfusions: the time and person come from the unit's own trace. The donation number is not carried into the chart. */
export function transfusionEntries(units,traces,patient){
 const out=[];
 for(const u of patientUnits(units,patient)){
  const title=[str(u.productCode),str(u.groupCode)].filter(Boolean).join(" · ");
  const trace=Array.isArray(traces?.[u.unitId])?traces[u.unitId]:[];
  const flag=u.reservation?.reactionOpen===true?"reaction":"";
  const base={key:"unit:"+u.unitId,kind:"transfusion",title,amount:"",route:"",site:"",reason:"",late:false,encounter:null,flag};
  if(u.state==="ADMINISTERED"){
   const ev=[...trace].reverse().find(e=>e&&e.toState==="ADMINISTERED"&&time(e.occurredAt)!==null);
   if(ev)out.push({...base,status:"given",at:ev.occurredAt,timeKind:"done",actor:UUID.test(ev.actorId??"")?ev.actorId:null});
   else if(time(u.reservation?.issuedAt)!==null)out.push({...base,status:"given",at:u.reservation.issuedAt,timeKind:"issued",actor:null});
  }else if(time(u.reservation?.issuedAt)!==null){
   const ev=[...trace].reverse().find(e=>e&&e.toState==="ISSUED");
   out.push({...base,status:"issued",at:u.reservation.issuedAt,timeKind:"done",actor:ev&&UUID.test(ev.actorId??"")?ev.actorId:null});
  }
 }
 return out;
}

// ---- merging ----

/** One list, each record once, newest first. */
export function mergeEntries(lists){
 const seen=new Map();
 for(const list of lists)for(const e of Array.isArray(list)?list:[])if(e&&e.key&&!seen.has(e.key))seen.set(e.key,e);
 return [...seen.values()].sort((a,b)=>(time(b.at)??0)-(time(a.at)??0)||(a.key<b.key?-1:a.key>b.key?1:0));
}
export function inWindow(entries,window){
 if(!window)return entries;
 return entries.filter(e=>{const t=time(e.at);return t!==null&&t>=window.from&&t<=window.to;});
}
/** An empty choice means every kind. */
export function byKinds(entries,kinds){return kinds&&kinds.size?entries.filter(e=>kinds.has(e.kind)):entries;}
export function kindCounts(entries){
 const out=Object.fromEntries(KINDS.map(k=>[k,0]));
 for(const e of entries)if(Object.hasOwn(out,e.kind))out[e.kind]+=1;
 return out;
}
/** The calendar day of a moment in the hospital's time zone (UTC when the zone is not known). */
export function dayKey(iso,zone){
 const d=new Date(iso);
 if(Number.isNaN(d.getTime()))return "";
 const fmt=z=>{const p={};for(const x of new Intl.DateTimeFormat("en-CA",{timeZone:z,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d))p[x.type]=x.value;return p.year+"-"+p.month+"-"+p.day;};
 try{return fmt(zone||"UTC");}catch{return fmt("UTC");}
}
/** Entries already sorted newest first, grouped by hospital day in the same order. */
export function groupByDay(entries,zone){
 const days=[];
 for(const e of entries){
  const day=dayKey(e.at,zone);
  const last=days[days.length-1];
  if(last&&last.day===day)last.entries.push(e);else days.push({day,entries:[e]});
 }
 return days;
}

// ---- read outcomes ----

const SWITCHED_OFF=new Set(["module_not_authorized","cell_not_integrated","blood_bank_not_configured"]);
/** What a refused read means for the person looking at the chart. */
export function failureOf(status,code){
 if(status===401)return "login";
 if(status===403||status===404)return "denied";
 if(status===503&&SWITCHED_OFF.has(code))return "off";
 return "unavailable";
}
const PRIORITY=["login","denied","off","unavailable"];
/** Several reads of one source: ready when any answered (partial when some failed), otherwise the most telling failure. */
export function combineReads(results){
 if(!results.length||results.some(r=>r.ok))return {phase:"ready",partial:results.some(r=>!r.ok)};
 const phase=PRIORITY.find(p=>results.some(r=>r.failure===p))??"unavailable";
 return {phase,partial:false};
}
export function statusTone(status){
 return status==="missed"||status==="refused"?"urgent":status==="held"||status==="omitted"||status==="not_done"?"warning":status==="given"||status==="done"||status==="verified"?"good":status==="issued"?"info":undefined;
}
