/** Printable lists of the wards, the consultation rooms, the appointments and the maternity. The rows are made in lib/print-lists/wards.ts. */
import {Activity,ArrowLeftRight,Baby,BedDouble,BedSingle,Building2,CalendarDays,ClipboardList,DoorOpen} from "lucide-react";
import {dayStart} from "../../../lib/dashboards/my-work-totals";
import {readFacilityProfile} from "../../../lib/facility-configuration/facility-settings";
import {activitySheet,appointmentsSheet,bedsSheet,birthsSheet,byWords,censusSheet,daysBack,freeBedsSheet,movementsSheet,pointsSheet,wardName,wardsSheet} from "../../../lib/print-lists/wards";
import type {Appointment,Bed,Birth,Board,Clock,Door,Outcome,People,Person,Point,Throughput,Ward} from "../../../lib/print-lists/wards";
import {ListReadError,readExtra,readJson} from "../read";
import type {PrintGroup} from "../types";

const BEDS="/api/beds/proxy/";
/** The hospital's own clock; without its time zone no day can be cut out, so nothing is printed on a guess. */
export async function hospitalClock():Promise<Clock>{
 const p=await readFacilityProfile();
 return {zone:p.timeZone??null,dateFormat:p.values.dateFormat,timeFormat:p.values.timeFormat,now:new Date().toISOString()};
}
const zoneOf=(c:Clock):string=>{if(!c.zone)throw new ListReadError("unavailable");return c.zone;};
const nextDay=(day:string)=>new Date(Date.parse(day+"T00:00:00Z")+86_400_000).toISOString().slice(0,10);
const readWards=async(signal?:AbortSignal)=>(await readJson<{wards:Ward[]}>(BEDS+"occupancy",signal)).wards;
/** The board of every ward, six at a time. One board that cannot be read stops the list: a ward is never left out in silence. */
async function readBoards(wards:readonly Ward[],signal?:AbortSignal):Promise<Board[]>{
 const out:Board[]=[];let next=0;
 await Promise.all(Array.from({length:Math.min(6,wards.length)},async()=>{while(next<wards.length){const i=next++,ward=wards[i];
  out[i]={ward,beds:(await readJson<{beds:Bed[]}>(BEDS+"board/"+ward.wardId,signal)).beds};}}));
 return out;
}
/** Names as the registry gives them to this job, 50 in one read. A refused read leaves the names empty; the sheet says so. */
async function readPeople(ids:readonly (string|null|undefined)[],signal?:AbortSignal):Promise<People>{
 const all=[...new Set(ids.filter((x):x is string=>!!x).map(x=>x.toLowerCase()))].sort(),parts:string[][]=[];
 for(let i=0;i<all.length;i+=50)parts.push(all.slice(i,i+50));
 const read=await Promise.all(parts.map(p=>readExtra<{items:Person[]}>("/api/registry/proxy/names?ids="+p.join(","),signal)));
 return new Map(read.flatMap(r=>r?.items??[]).map(p=>[p.patientId.toLowerCase(),p]));
}
/** A day's appointments. The service gives 100 at most in one read, so a fuller window is read in halves. */
async function readDay(from:number,to:number,signal?:AbortSignal):Promise<{items:Appointment[];complete:boolean}>{
 const r=await readJson<{items:Appointment[];hasMore:boolean}>("/api/scheduling/proxy/appointments/day?limit=100&from="+encodeURIComponent(new Date(from).toISOString())+"&to="+encodeURIComponent(new Date(to).toISOString()),signal);
 if(!r.hasMore||to-from<=60000)return {items:r.items,complete:!r.hasMore};
 const half=from+Math.floor((to-from)/2),both=await Promise.all([readDay(from,half,signal),readDay(half,to,signal)]);
 return {items:both.flatMap(x=>x.items),complete:both.every(x=>x.complete)};
}

export const WARDS:PrintGroup={id:"wards",title:["Wards and beds","Services et lits"],icon:BedDouble,lists:[
 {id:"wards",institutional:true,title:["Wards","Services d’hospitalisation"],say:["Every ward with its beds: occupied, free and out of use","Chaque service avec ses lits : occupés, libres et hors service"],icon:Building2,ref:"WRD",module:"M04",
  load:async({lang,signal})=>{const [w,c]=await Promise.all([readWards(signal),hospitalClock()]);return wardsSheet(w,lang,c);}},
 {id:"beds",institutional:true,title:["Beds by ward","Lits par service"],say:["Every bed and its state, ward by ward","Chaque lit et son état, service par service"],icon:BedDouble,ref:"BED",module:"M04",
  load:async({lang,signal})=>{const [b,c]=await Promise.all([readWards(signal).then(w=>readBoards(w,signal)),hospitalClock()]);return bedsSheet(b,lang,c);}},
 {id:"free-beds",title:["Free beds now","Lits libres maintenant"],say:["The beds without a patient, and whether they are ready","Les lits sans patient, et s’ils sont prêts"],icon:BedSingle,ref:"FREE",module:"M04",
  load:async({lang,signal})=>{const [b,c]=await Promise.all([readWards(signal).then(w=>readBoards(w,signal)),hospitalClock()]);return freeBedsSheet(b,lang,c);}},
 {id:"ward-census",title:["Patients in a ward","Patients d’un service"],say:["The patients in the beds of one ward now","Les patients présents dans les lits d’un service"],icon:ClipboardList,ref:"CENS",module:"M04",landscape:true,
  params:[{key:"ward",label:["Ward","Service"],kind:"choice",options:async({lang,signal})=>(await readWards(signal)).map(w=>({value:w.wardId,label:wardName(w)})).sort((a,b)=>byWords(lang)(a.label,b.label))}],
  load:async({lang,param,signal})=>{
   const [wards,c]=await Promise.all([readWards(signal),hospitalClock()]);
   const board=(await readBoards(wards.filter(w=>w.wardId===param.ward),signal))[0]??null;
   return censusSheet(board,await readPeople(board?.beds.map(b=>b.patientId)??[],signal),lang,c);}},
 {id:"day-movements",title:["Admissions and discharges of a day","Admissions et sorties d’un jour"],say:["Who was placed in a bed and who left on the chosen day","Qui a été installé dans un lit et qui est sorti le jour choisi"],icon:ArrowLeftRight,ref:"MOVE",module:"M04",
  params:[{key:"day",label:["Day","Jour"],kind:"date"}],
  load:async({lang,param,signal})=>{
   const c=await hospitalClock(),back=daysBack(param.day,c,dayStart(param.day,zoneOf(c)));
   const [boards,outcomes]=await Promise.all([readWards(signal).then(w=>readBoards(w,signal)),back===null?null:readJson<{items:Outcome[];truncated:boolean}>(BEDS+"outcomes-confirmed/"+back,signal)]);
   const people=await readPeople([...boards.flatMap(b=>b.beds.map(x=>x.patientId)),...(outcomes?.items??[]).map(x=>x.patientId)],signal);
   return movementsSheet(param.day,boards,outcomes,people,lang,c);}},
 {id:"ward-activity",title:["Ward activity","Activité des services"],say:["Admissions, discharges, moves and deaths of each ward, in numbers","Admissions, sorties, déplacements et décès de chaque service, en chiffres"],icon:Activity,ref:"ACT",module:"M04",
  params:[{key:"days",label:["Period","Période"],kind:"choice",options:({lang})=>[1,7,30,90].map(n=>({value:String(n),label:lang==="fr"?(n===1?"Dernières 24 heures":n+" derniers jours"):(n===1?"Last 24 hours":"Last "+n+" days")}))}],
  load:async({lang,param,signal})=>{const [t,w,c]=await Promise.all([readJson<Throughput>(BEDS+"throughput/"+(param.days||"1"),signal),readWards(signal),hospitalClock()]);return activitySheet(t,w,lang,c);}},
 {id:"consultation-rooms",institutional:true,title:["Consultation rooms and points","Salles et postes de consultation"],say:["Every consultation room or point and who works there","Chaque salle ou poste de consultation et qui y travaille"],icon:DoorOpen,ref:"ROOM",module:"M03",
  load:async({lang,signal})=>{
   const [p,d,c]=await Promise.all([readJson<{points:Point[]}>("/api/clinical/triage/consultation/points",signal),readExtra<{points:Door[]}>("/api/clinical/triage/queue-calls/points",signal),hospitalClock()]);
   return pointsSheet(p.points,d?.points??null,lang,c);}},
 {id:"appointments",title:["Appointments of a day","Rendez-vous d’un jour"],say:["Every appointment of the chosen day, clinic by clinic","Tous les rendez-vous du jour choisi, consultation par consultation"],icon:CalendarDays,ref:"APPT",module:"M02",
  params:[{key:"day",label:["Day","Jour"],kind:"date"}],
  load:async({lang,param,signal})=>{
   const c=await hospitalClock(),zone=zoneOf(c),r=await readDay(dayStart(param.day,zone).getTime(),dayStart(nextDay(param.day),zone).getTime(),signal);
   return appointmentsSheet(param.day,r.items,r.complete,await readPeople(r.items.map(x=>x.patientRef),signal),lang,c);}},
 {id:"births",read:"maternity",title:["Birth register","Registre des naissances"],say:["Every birth of the chosen month","Toutes les naissances du mois choisi"],icon:Baby,ref:"BIRTH",module:"M10",landscape:true,signs:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"}],
  load:async({lang,param,signal})=>{
   const [r,c]=await Promise.all([readJson<{items:Birth[]}>("/api/maternity/proxy/births",signal),hospitalClock()]);zoneOf(c);
   return birthsSheet(param.month,r.items,await readPeople(r.items.map(b=>b.motherPatientId),signal),lang,c);}},
]};
