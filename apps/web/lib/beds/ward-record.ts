/**
 * What the inpatient record reads and shows: every vital sign of a stay, the hospital's own clock, and the one bed a transfer names.
 * No React and no address of its own, so it is tested without a browser.
 */
import {facilityClockIn,facilityDay} from "../facility-format.ts";

/** The hospital's day and time of a moment ("2026-12-24 00:20"), in one fixed form so that rows can be cut and compared. */
export function stayTime(iso:unknown,zone?:string|null):string{
 return typeof iso==="string"&&facilityDay(iso,zone)?facilityDay(iso,zone)+" "+facilityClockIn(iso,zone):"—";
}

/** Each column of the drawn table and the codes its readings carry: the ones staff screens write first, then the international one of a device. */
export const VITAL_CODES={sys:["BP_SYSTOLIC","8480-6"],dia:["BP_DIASTOLIC","8462-4"],pulse:["HEART_RATE","8867-4"],breath:["RESPIRATORY_RATE","9279-1"],
 temp:["BODY_TEMPERATURE","8310-5"],spo2:["SPO2_ROOM_AIR","SPO2_ON_OXYGEN","2708-6"]} as const;
type Column=keyof typeof VITAL_CODES;
const COLUMNS=Object.keys(VITAL_CODES) as Column[];
/** Readings that no longer count: withdrawn, refused, or replaced by a corrected one. */
const VOID=["ENTERED_IN_ERROR","REJECTED","INVALIDATED","CORRECTED"];
export type VitalReading={column:Column;value:string;at:string;by:string|null};
type Row={id?:string;value:string;measuredAt:string;status:string;author?:string|null};
type Page={patientId?:string;encounterId?:string;data?:{observations?:Row[];nextCursor?:string|null}}|null;
/** Reads one address: the HTTP status (0 when nothing answered) and the body. */
export type Get=(url:string)=>Promise<{status:number;body:unknown}>;

/**
 * Every reading of the stay. The service answers oldest first, a page at a time: stopping at the first page would hide the newest readings.
 * A page that fails fails the whole read, with its status: part of a chart is never shown as the chart.
 */
export async function readVitals(patient:string,encounter:string,get:Get):Promise<VitalReading[]|{failed:number}>{
 const out:VitalReading[]=[];
 const wanted=COLUMNS.flatMap(column=>VITAL_CODES[column].map(code=>({column,code})));
 let failed:number|null=null;
 const worker=async()=>{
  for(let next=wanted.shift();next&&failed===null;next=wanted.shift()){
   let after:string|null="";
   while(after!==null&&failed===null){
    const r=await get("/api/clinical/longitudinal/"+patient+"/"+encounter+"/observations?code="+encodeURIComponent(next.code)+"&limit=100"+(after?"&afterId="+encodeURIComponent(after):""));
    const page=r.body as Page,rows=page?.data?.observations;
    if(r.status!==200){failed=r.status;return;}
    if(page?.patientId!==patient||page.encounterId!==encounter||!Array.isArray(rows)){failed=503;return;}
    for(const x of rows)if(!VOID.includes(x.status))out.push({column:next.column,value:x.value,at:x.measuredAt,by:x.author??null});
    const cursor:unknown=page.data?.nextCursor;
    // A cursor that does not move would read the same page for ever.
    if(typeof cursor==="string"&&cursor===after){failed=503;return;}
    after=typeof cursor==="string"?cursor:null;
   }
  }
 };
 await Promise.all(Array.from({length:4},worker));
 return failed===null?out:{failed};
}

/** The drawn rows, newest first: time, pressure, pulse, breathing, temperature, oxygen, by. Readings of one moment share a row. */
export function vitalRows(readings:readonly VitalReading[],zone?:string|null):string[][]{
 const moments=new Map<number,Partial<Record<Column,string>>&{by?:string;at:string}>();
 for(const r of readings){
  const at=Date.parse(r.at),row=moments.get(at)??{at:r.at};
  row[r.column]=r.value;if(r.by)row.by=r.by;moments.set(at,row);
 }
 return [...moments].sort((a,b)=>b[0]-a[0]).map(([,v])=>[stayTime(v.at,zone),v.sys||v.dia?(v.sys??"—")+"/"+(v.dia??"—"):"—",v.pulse??"—",v.breath??"—",v.temp??"—",v.spo2??"—",v.by??"—"]);
}

export type BoardBed={bedId:string;bed:string;status:string;assignmentId?:string|null;/** Free, not clean yet, and the ward asks for a clean bed first. */waitsForCleaning?:boolean};
/** The bed of the chosen ward with this number. Two wards may use the same number, so the ward is always named first. */
export function bedToMoveTo(beds:readonly BoardBed[],code:string):BoardBed|"unknown"|"taken"{
 const wanted=code.trim().toLowerCase(),hit=wanted?beds.find(x=>x.bed.trim().toLowerCase()===wanted):undefined;
 return !hit?"unknown":hit.assignmentId||hit.status!=="IN_SERVICE"?"taken":hit;
}

type Waiting={handoverId:string;status:string;receiverId?:string|null};
/** The handover on screen: the one the person opened, else the first that waits for them, else the first that waits, else the latest. "Accept" acts on this one and no other. */
export function handoverShown<H extends Waiting>(list:readonly H[],opened:string|null,me:string|null=null):H|undefined{
 return list.find(h=>h.handoverId===opened)??list.find(h=>me!==null&&mayAcceptHandover(h,me))??list.find(h=>h.status==="SUBMITTED")??list[0];
}
/** Only the person a waiting handover was given to accepts it. When the page does not know who is signed in, the service answers. */
export function mayAcceptHandover(h:Waiting|undefined,me:string|null):boolean{
 return h?.status==="SUBMITTED"&&(me===null||!h.receiverId||h.receiverId.toLowerCase()===me.toLowerCase());
}

const DAY=86_400_000,HALF_DAY=DAY/2;
const shiftDay=(day:string,by:number)=>new Date(Date.parse(day+"T12:00:00Z")+by*DAY).toISOString().slice(0,10);
/**
 * The day of a clock time that only names the hour. past: a time later than now was yesterday (found at 23:50, written at 00:10).
 * next: a time already gone is tomorrow (for 02:00, written at 22:00). Only within half a day: further away the time is a slip of the
 * hand, and "" is answered so that the form says so instead of choosing a day nobody meant. at: the moment of a hospital day and time.
 */
export function dayOfTime(which:"past"|"next",today:string,time:string,at:(dayAndTime:string)=>string,now=Date.now()):string{
 const moment=(day:string)=>Date.parse(at(day+"T"+time));
 const same=moment(today);
 if(!Number.isFinite(same))return "";
 if(which==="past"?same<=now+60_000:same>=now-60_000)return today;
 const other=shiftDay(today,which==="past"?-1:1),away=which==="past"?now-moment(other):moment(other)-now;
 return away>=0&&away<=HALF_DAY?other:"";
}
