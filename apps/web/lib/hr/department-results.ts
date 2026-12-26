/**
 * "Results" of My department: how the head's own department does today and over the last 7 days. Pure functions over answers of reads that exist
 * already; nothing here grants a right or makes up a number. A figure that was refused or is not recorded is absent, never 0.
 */
import {bloodView,imagingView,labView,pharmacyView,type Reads} from "../dashboards/diagnostics.mjs";
export type Figure={key:string;en:string;fr:string;today:string|null;week:string|null};
export type Kind="blood"|"pharmacy"|"maternity"|"laboratory"|"imaging"|"theatre"|"emergency"|"money"|"outpatient"|"care";

/** The seven days that end today, oldest first. A date that is not one gives none. */
export function lastSevenDays(today:string):string[]{
 const at=Date.parse(today+"T00:00:00Z");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(today)||!Number.isFinite(at))return [];
 return Array.from({length:7},(_,i)=>new Date(at-(6-i)*86400000).toISOString().slice(0,10));
}

// The order matters: "Outpatient Pharmacy" is a pharmacy and "Blood Bank" is not the laboratory. English and French names.
const KINDS:[Kind,RegExp][]=[
 ["blood",/blood bank|banque de sang|transfusion/],["pharmacy",/pharmac/],["maternity",/maternit|labou?r (and|&) delivery|accouchement/],
 ["laboratory",/laborato|phlebotom|clinical chemistry|biochimi|microbiolog|histopatholog|molecular diag|specimen/],
 ["imaging",/imaging|imagerie|radiolog|x-?ray|ultrasound|echograph|scanner|mammogra|\b(ct|mri|irm)\b/],
 ["theatre",/theatre|theater|bloc operatoire|day surgery/],["emergency",/emergenc|urgence|triage/],
 ["money",/cashier|caisse|billing|facturation|finance|comptab/],["outpatient",/outpatient|consultations? externe|reception|accueil|registration/]];
/** What a department does, from its name. Any other department is "care": only figures that carry its own name or code are shown. */
export function kindOf(name:string):Kind{
 const plain=name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 return KINDS.find(([,r])=>r.test(plain))?.[0]??"care";
}

/** The statistics area of a kind, the indicators to show and the read (module-status.mjs) that says whether this person may ask. */
export const AREAS:Partial<Record<Kind,{area:string;read:"statistics"|"opsStatistics"|"pharmacyStatistics";keys:string[]}>>={
 laboratory:{area:"laboratory",read:"statistics",keys:["laboratory.tests_ordered","laboratory.tests_completed","laboratory.tests_pending","laboratory.results_critical","laboratory.reports_released"]},
 imaging:{area:"imaging",read:"statistics",keys:["imaging.examinations_requested","imaging.examinations_performed","imaging.examinations_reported","imaging.examinations_pending"]},
 emergency:{area:"triage",read:"statistics",keys:["triage.arrivals","triage.assessments_completed","triage.waiting_for_clinician_now","triage.emergency_visits_admitted"]},
 outpatient:{area:"outpatient",read:"statistics",keys:["outpatient.people_attending","outpatient.consultations_completed","outpatient.left_before_being_seen"]},
 maternity:{area:"maternity",read:"statistics",keys:["maternity.women_with_newborn_registered","maternity.newborns_registered"]},
 pharmacy:{area:"pharmacy",read:"pharmacyStatistics",keys:["pharmacy.prescriptions_received","pharmacy.prescriptions_fully_dispensed","pharmacy.prescriptions_not_dispensed","pharmacy.dispensing_events"]},
 blood:{area:"blood",read:"opsStatistics",keys:["blood.requests","blood.units_received","blood.units_issued","blood.units_transfused"]},
 theatre:{area:"surgery",read:"opsStatistics",keys:["surgery.cases_scheduled","surgery.cases_completed","surgery.cases_cancelled"]},
};
/** A ward or a clinic: the figures the statistics give for that ward or clinic by its own code. */
export const OWN_AREAS:{area:string;dim:"ward"|"clinic";keys:string[]}[]=[
 {area:"inpatient",dim:"ward",keys:["inpatient.current_inpatients","inpatient.admissions","inpatient.deaths"]},
 {area:"outpatient",dim:"clinic",keys:["outpatient.people_attending","outpatient.consultations_completed","outpatient.left_before_being_seen"]}];

type Row={indicator:string;breakdown?:Record<string,string>|null;value:string|null;status:string};
export type Area={indicators:{key:string;en:string;fr:string}[];rows:Row[]};
const same=(a:unknown,b:string)=>String(a??"").trim().toLowerCase()===b.trim().toLowerCase();
/**
 * The chosen figures of one statistics area, today beside the last 7 days. Without `own`, the total of the hospital; with it, only the rows that
 * carry the department's code or name. The words are the service's own, without the explanation in brackets.
 */
export function figuresOf(today:Area|null,week:Area|null,keys:string[],own?:{dim:string;names:string[]}):Figure[]{
 const value=(a:Area|null,key:string)=>{
  const r=a?.rows.find(x=>{
   if(x.indicator!==key||x.status!=="OBSERVED"||x.value===null)return false;
   const b=Object.entries(x.breakdown??{});
   return own?b.length===1&&b[0]![0]===own.dim&&own.names.some(n=>!!n&&same(b[0]![1],n)):b.length===0;
  });
  return r?.value??null;
 };
 const short=(s:string)=>s.split(" (")[0]!.trim();
 return keys.flatMap(key=>{
  const i=[...(today?.indicators??[]),...(week?.indicators??[])].find(x=>x.key===key),t=value(today,key),w=value(week,key);
  return i&&(t!==null||w!==null)?[{key,en:short(i.en),fr:short(i.fr),today:t,week:w}]:[];
 });
}

export type Duty={staffNumber:string;startsAt:string;state:string};
export type DayResult={day:string;planned:number;onLeave:number;open:number|null;short:number|null};
/** One line per day that could be read. `open` and `short` stay unknown (null) on a day without an approved roster. A person with two shifts counts once.
 * The service gives a day every shift that touches it; a night shift counts here on the day it starts only, as in coverOf, so that the columns of a line go together. */
export function teamDays(days:string[],answers:(Duty[]|null)[],cover:Map<string,{open:number;short:number}>,dayOf:(iso:string)=>string|null):DayResult[]{
 return days.flatMap((day,i)=>{
  const rows=answers[i]?.filter(x=>dayOf(x.startsAt)===day);
  if(!rows)return [];
  const people=(l:Duty[])=>new Set(l.map(x=>x.staffNumber)).size;
  return [{day,planned:people(rows),onLeave:people(rows.filter(x=>x.state==="ON_LEAVE")),open:cover.get(day)?.open??null,short:cover.get(day)?.short??null}];
 });
}
/** Today: at work, and expected by now without having clocked in. */
export function teamNow(rows:Duty[]):{atWork:number;late:number;later:number;onLeave:number}{
 const n=(s:string)=>new Set(rows.filter(x=>x.state===s).map(x=>x.staffNumber)).size;
 return {atWork:n("CLOCKED_IN"),late:n("DUE"),later:n("UPCOMING"),onLeave:n("ON_LEAVE")};
}
type RosterLike={id:string;departmentId:string;periodStart:string;periodEnd:string;revision:number;status:string};
/** The approved rosters that cover any of the days. */
export const rostersOf=<T extends RosterLike>(rows:T[],departmentId:string,days:string[]):T[]=>
 rows.filter(r=>r.departmentId===departmentId&&r.status==="PUBLISHED"&&!!days.length&&r.periodStart<=days[days.length-1]!&&r.periodEnd>=days[0]!);
/** For each day of an approved roster: shifts nobody has, and shifts with fewer people than the minimum. */
export function coverOf(rosters:{roster:RosterLike;shifts:{startsAt:string;staffId:string|null}[];cover:{day:string}[]}[],days:string[],dayOf:(iso:string)=>string|null){
 const out=new Map<string,{open:number;short:number}>();
 for(const x of rosters)for(const day of days){
  if(day<x.roster.periodStart||day>x.roster.periodEnd)continue;
  const was=out.get(day)??{open:0,short:0};
  out.set(day,{open:was.open+x.shifts.filter(s=>!s.staffId&&dayOf(s.startsAt)===day).length,short:was.short+x.cover.filter(c=>c.day===day).length});
 }
 return out;
}

type Task={status:string;dueAt:string;doneAt:string|null};
/** Tasks finished today and in the 7 days, and how many of them after the time they were due. Withdrawn tasks are not work done. */
export function tasksDone(tasks:Task[],days:string[],dayOf:(iso:string)=>string|null){
 const done=tasks.filter(t=>t.status==="PERFORMED"&&!!t.doneAt&&days.includes(dayOf(t.doneAt)??""));
 const count=(l:Task[])=>({done:l.length,late:l.filter(t=>Date.parse(t.doneAt!)>Date.parse(t.dueAt)).length});
 return {today:count(done.filter(t=>dayOf(t.doneAt!)===days[days.length-1])),week:count(done)};
}

/** What waits now, from the lists the department's own pages read. atLeast: the list was full, so there may be more. */
export type Waiting={key:string;en:string;fr:string;count:number;atLeast:boolean};
/** Which module opens each kind's work lists. A person who cannot open it is not shown the figures, and the lists are not asked for. */
export const WORK_MODULE:Partial<Record<Kind,string>>={laboratory:"M11",imaging:"M12",pharmacy:"M13",blood:"M15",emergency:"M03"};
/** A figure is given only when every list it is made of was read; one refused list leaves the figure out. */
export function waitingOf(kind:Kind,reads:Reads,now:number):Waiting[]{
 const read=(ids:string[])=>ids.every(i=>{const r=reads[i];return r?.phase==="ready"||r?.phase==="empty";});
 const full=(ids:string[])=>ids.some(i=>{const r=reads[i] as {capped?:boolean}|undefined;return !!r?.capped;});
 const one=(ids:string[],key:string,en:string,fr:string,count:()=>number):Waiting[]=>read(ids)?[{key,en,fr,count:count(),atLeast:full(ids)}]:[];
 const rows=(id:string)=>(reads[id] as {rows?:unknown[]}|undefined)?.rows?.length??0;
 if(kind==="laboratory")return [
  ...one(Object.keys(reads).filter(k=>k.startsWith("orders-")||k==="bench"),"lab.open","Orders not finished","Demandes non terminées",()=>labView(reads,now).open.length),
  ...one(["critical"],"lab.critical","Critical results nobody has answered","Résultats critiques sans réponse",()=>labView(reads,now).critical.length)];
 if(kind==="imaging")return [
  ...one(["requests"],"img.open","Examinations not finished","Examens non terminés",()=>imagingView(reads).open.length),
  ...one(["verification"],"img.verify","Reports to verify","Comptes rendus à valider",()=>imagingView(reads).verification.length)];
 if(kind==="pharmacy")return one(["queue"],"rx.waiting","Prescriptions waiting","Ordonnances en attente",()=>pharmacyView(reads,now).queue.length);
 if(kind==="blood")return [
  ...one(["units-AVAILABLE"],"bb.available","Blood units available","Poches de sang disponibles",()=>bloodView(reads).available.length),
  ...one(["units-RESERVED"],"bb.reserved","Blood units reserved","Poches de sang réservées",()=>bloodView(reads).reserved.length)];
 if(kind==="emergency")return [
  ...one(["queue"],"ed.queue","Patients in the triage queue","Patients dans la file de triage",()=>rows("queue")),
  ...one(["doctor"],"ed.doctor","Patients waiting for a doctor","Patients en attente d’un médecin",()=>rows("doctor"))];
 return [];
}
