/**
 * Referral-and-transport registers of drawing 17 for transport, joined to the transport service (operations proxy M25, /transport/...). Connected:
 * the dispatch board (vehicles and trips of one read), the open exceptions, and Resolve (an exception is resolved with a note, by a different
 * person from the one who raised it: the service refuses the same person). Requests, assignments, trip start, costs and vehicle checks are
 * recorded against a trip identifier and coded values the drawn forms do not carry. Fleet, vehicle checks and trip cost decisions use V622.
 */
import {b,first,getRows,phaseOf,short,str,upper,words} from "./connect-util";
import type {ActResult,Bi,Connector,Connectors,ReadResult,RegRow} from "./types";
import {currencyCodeNow} from "../../../lib/facility-currency";
import {withCases,type CaseAnswer,type CaseIO} from "./connect-cases";
import {linkedPatient,withPatient} from "./patient-lookup";

const base="/api/operations/proxy/M25/transport/";
const classic="/workforce/transport/transport-dispatch-board";
const WHY:Bi=b("the service records this against a trip identifier with coded values (event type, exception kind, cost centre) that the drawn form does not carry. Use the working screen.",
 "le service enregistre ceci sur un identifiant de course avec des valeurs codées (type d’événement, nature d’incident, centre de coût) que le formulaire dessiné ne porte pas. Utilisez l’écran de travail.");
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
type Board={trips?:Record<string,unknown>[];vehicles?:Record<string,unknown>[]};
async function board(map:(b:Board)=>RegRow[]):Promise<ReadResult>{
 try{
  const res=await fetch(base+"board?limit=50",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(!res.ok)return {phase:phaseOf(res.status,body&&typeof body==="object"&&"error" in body?str((body as Record<string,unknown>).error):"")};
  return body&&typeof body==="object"?{phase:"ready",rows:map(body as Board)}:{phase:"unavailable"};
 }catch{return {phase:"unavailable"};}
}
const tripRow=(r:Record<string,unknown>,st:string,v:Record<string,string>):RegRow=>({id:short(r.trip_id),key:str(r.trip_id),st,raw:r,at:null,v,log:[]});
const TRIP_NEW=["REQUESTED","OPEN","PENDING","SCHEDULED"],TRIP_SENT=["DISPATCHED","ASSIGNED","ACCEPTED"],TRIP_DONE=["COMPLETED","CLOSED","DELIVERED"];
const route=(r:Record<string,unknown>)=>[str(r.origin_ref),str(r.destination_ref)].filter(Boolean).join(" → ");

const board_:Connector={reasonAct:b("a vehicle's state follows its trips and its position; the service has no manual busy or out-of-service step.","l’état d’un véhicule suit ses courses et sa position ; le service n’a pas d’étape manuelle occupé ou hors service."),
 classic,
 read:()=>board(d=>(d.vehicles??[]).map(r=>{
  const s=upper(r.vehicle_status);
  return {id:str(r.plate)||short(r.vehicle_id),key:str(r.vehicle_id),st:["OUT_OF_SERVICE","UNAVAILABLE","OFFLINE"].includes(s)?"OFF":upper(r.manual_availability)==="BUSY"?"PROGRESS":upper(r.manual_availability)==="FREE"?"OK":["BUSY","ON_TRIP","ASSIGNED"].includes(s)||r.on_trip===true?"PROGRESS":"OK",raw:r,at:str(r.recorded_at)||null,log:[],
   v:{f0:str(r.plate),f1:str(r.crew),f2:str(r.freshness)==="NO_FIX"?"":[str(r.latitude),str(r.longitude)].filter(Boolean).join(", "),f3:str(r.freshness)==="NO_FIX"?"":str(r.recorded_at).slice(11,16)}};
 }))};
const trequest:Connector={reasonAct:WHY,reasonCreate:WHY,classic,
 read:()=>board(d=>(d.trips??[]).map(r=>tripRow(r,TRIP_NEW.includes(upper(r.status))?"NEW":"PROGRESS",{f0:"",f1:str(r.origin_ref),f2:str(r.destination_ref),f3:"",f4:"",f5:""})))};
const assign:Connector={reasonAct:WHY,reasonCreate:WHY,classic,
 read:()=>board(d=>(d.trips??[]).filter(r=>!TRIP_NEW.includes(upper(r.status))).map(r=>tripRow(r,TRIP_SENT.includes(upper(r.status))?"OK":"SENT",{f0:str(r.title),f1:"",f2:"",f3:route(r),f4:str(r.destination_ref)})))};
const trips:Connector={reasonAct:WHY,reasonCreate:WHY,classic:"/workforce/transport/transport-execution-and-handover",
 read:()=>board(d=>(d.trips??[]).filter(r=>!TRIP_NEW.includes(upper(r.status))).map(r=>tripRow(r,TRIP_SENT.includes(upper(r.status))?"SENT":TRIP_DONE.includes(upper(r.status))?"DONE":"PROGRESS",{f0:str(r.title),f1:"",f2:"",f3:"",f4:""})))};
/** Resolves a transport exception with a note. The service refuses the person who raised it. */
const resolve=async(row:RegRow,input:Record<string,string|boolean>):Promise<ActResult>=>{
 try{
  const res=await fetch(base+"exceptions/"+row.key+"/resolve",{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf()},body:JSON.stringify({outcome:"RESOLVED",note:str(input.why).trim()})});
  if(res.ok)return {ok:true};
  let code="request_failed";try{const v=await res.json();if(v&&typeof v.error==="string")code=v.error;}catch{/* a refusal with no body */}
  return {ok:false,error:code,status:res.status};
 }catch{return {ok:false,error:"operations_unavailable",status:0};}
};
const exceptions:Connector={reasonCreate:WHY,reasonAct:b("escalation is raised from the trip with a coded kind; Resolve is connected.","l’escalade se fait depuis la course avec une nature codée ; Résoudre est connecté."),classic:"/workforce/transport/transport-history-and-exceptions",
 act:{a1:resolve},
 read:()=>getRows(base+"exceptions?state=OPEN&limit=50",rows=>rows.map(r=>({id:short(first(r,["exception_id","id"])),key:first(r,["exception_id","id"]),st:upper(r.state)==="ESCALATED"||upper(r.kind)==="ESCALATION"?"ALERT":"OPEN",raw:r,at:str(r.raised_at)||str(r.created_at)||null,log:[],
  v:{f0:short(r.trip_id),f1:first(r,["detail"])||words(str(r.kind)),f2:str(r.delay_minutes)}})))};
/** Fleet, vehicle checks and trip costs (V622): the register lists and their steps, through the operations proxy. */
async function rows(path:string,map:(r:Record<string,unknown>)=>RegRow):Promise<ReadResult>{
 try{
  const res=await fetch(base+path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(!res.ok)return {phase:phaseOf(res.status,body&&typeof body==="object"&&"error" in body?str((body as Record<string,unknown>).error):"")};
  return Array.isArray(body)?{phase:"ready",rows:(body as Record<string,unknown>[]).map(map)}:{phase:"unavailable"};
 }catch{return {phase:"unavailable"};}
}
async function send(path:string,payload:Record<string,unknown>):Promise<ActResult>{
 try{
  const res=await fetch(base+path,{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf()},body:JSON.stringify({commandId:crypto.randomUUID(),...payload})});
  if(res.ok)return {ok:true};
  let code="request_failed";try{const v=await res.json();if(v&&typeof v.error==="string")code=v.error;}catch{/* a refusal with no body */}
  return {ok:false,error:code,status:res.status};
 }catch{return {ok:false,error:"operations_unavailable",status:0};}
}
const note=(input:Record<string,string|boolean>)=>str(input.why).trim()||null;
const vehicleRow=(r:Record<string,unknown>):RegRow=>({id:str(r.registration),key:str(r.vehicleId),st:upper(r.status)==="OUT_OF_SERVICE"?"OFF":"OK",version:Number(r.version)||undefined,raw:r,
 at:str(r.createdAt)||null,log:[],v:{f0:str(r.registration),f1:upper(r.kind)==="AMBULANCE"?"Ambulance":"Utility",f2:str(r.insuranceUntil),f3:str(r.nextServiceOn)}});
const fleet:Connector={classic,
 read:()=>rows("vehicles?limit=100",vehicleRow),
 create:async input=>send("vehicles",{registration:str(input.f0).trim(),kind:str(input.f1)==="Ambulance"?"AMBULANCE":"UTILITY",insuranceUntil:str(input.f2),nextServiceOn:str(input.f3)}),
 act:{a0:async(row,input)=>send("vehicles/"+row.key+"/step",{expectedVersion:row.version,action:"OUT",note:note(input)}),
  a1:async(row,input)=>send("vehicles/"+row.key+"/step",{expectedVersion:row.version,action:"BACK",note:note(input)})}};
const CHECK_ST:Record<string,string>={NEW:"NEW",SIGNED:"DONE",FAULT:"ALERT",FIXED:"DONE"};
const checks:Connector={classic,
 read:()=>rows("vehicle-checks?limit=100",r=>({id:short(r.checkId),key:str(r.checkId),st:CHECK_ST[upper(r.status)]??"NEW",version:Number(r.version)||undefined,raw:r,
  at:str(r.createdAt)||null,log:[],v:{f0:str(r.registration),f1:words(str(r.fuel)),f2:words(str(r.oxygen)),f3:r.kitComplete===true?"Yes":"No",f4:str(r.faults)}})),
 create:async input=>{
  const reg=str(input.f0).trim().toUpperCase();
  const list=await rows("vehicles?limit=100",vehicleRow);
  if(list.phase!=="ready")return {ok:false,error:"vehicles_unavailable",status:0};
  const v=list.rows.find(x=>x.v.f0===reg);
  if(!v)return {ok:false,error:"vehicle_not_registered",status:404};
  return send("vehicle-checks",{vehicleId:v.key,fuel:upper(input.f1),oxygen:upper(input.f2),kitComplete:str(input.f3)==="Yes",faults:str(input.f4).trim()||null});
 },
 act:{a0:async(row,input)=>send("vehicle-checks/"+row.key+"/step",{expectedVersion:row.version,action:"SIGN",note:note(input)}),
  a1:async(row,input)=>send("vehicle-checks/"+row.key+"/step",{expectedVersion:row.version,action:"FAULT",note:note(input)}),
  a2:async(row,input)=>send("vehicle-checks/"+row.key+"/step",{expectedVersion:row.version,action:"FIXED",note:note(input)})},
 reasonCreate:b("the vehicle is found by its registration in the fleet register; register it there first.","le véhicule est retrouvé par son immatriculation dans le parc ; enregistrez-le d’abord.")};
const COST_ST:Record<string,string>={PENDING:"PENDING",APPROVED:"DONE",REFUSED:"REJECTED"};
const tripcost:Connector={classic,
 read:()=>rows("costs?limit=100",r=>({id:short(r.costId),key:str(r.costId),st:COST_ST[upper(r.decision)]??"PENDING",raw:r,at:str(r.recordedAt)||null,log:[],
  v:{f0:short(r.tripId),f1:words(str(r.costCentreRef)),f2:String(Number(r.amountMinor)||0),f3:str(r.noteRef)==="-"?"":str(r.noteRef)}})),
 act:{a0:async(row,input)=>send("costs/"+row.key+"/decision",{decision:"APPROVED",note:note(input)}),
  a1:async(row,input)=>send("costs/"+row.key+"/decision",{decision:"REFUSED",note:note(input)})},
 /** The trip is found by the reference the trip registers show (its first 8 characters) on the dispatch board; the cost centre is the drawn
  * kind (FUEL, TOLL, REPAIR, OTHER); the currency is the hospital's (facility profile) and the amount is turned into minor units for it.
  * A retry of the same cost is refused by the service (one cost per trip, centre and receipt), so a lost reply makes no duplicate. */
 create:async input=>{
  const ref=str(input.f0).trim().toUpperCase();
  const currency=currencyCodeNow()?.trim().toUpperCase()??"";
  if(!/^[A-Z]{3}$/.test(currency))return {ok:false,error:"currency_not_configured",status:0};
  const amount=Number(str(input.f2).replace(",","."));
  if(!ref||!Number.isFinite(amount)||amount<0)return {ok:false,error:"invalid_amount",status:400};
  const digits=new Intl.NumberFormat("en",{style:"currency",currency}).resolvedOptions().maximumFractionDigits??0;
  const list=await board(d=>(d.trips??[]).map(r=>tripRow(r,"PROGRESS",{})));
  if(list.phase!=="ready")return {ok:false,error:"trips_unavailable",status:0};
  // A trip started on the drawn Trips page is a register record; the service accepts a cost on either kind.
  const drawn=await caseCall("trips?limit=100");
  if(!drawn.ok||!Array.isArray(drawn.data))return {ok:false,error:"trips_unavailable",status:0};
  const known=[...list.rows,...(drawn.data as Record<string,unknown>[]).map(r=>({id:short(r.id),key:str(r.id)}))];
  const hits=known.filter(x=>x.id===ref||x.key.toUpperCase()===ref);
  if(hits.length!==1)return {ok:false,error:hits.length?"trip_reference_ambiguous":"trip_not_found",status:404};
  const kind=upper(input.f1);
  const centre=["FUEL","TOLL","REPAIR","OTHER"].includes(kind)?kind:"";
  if(!centre)return {ok:false,error:"invalid_reference",status:400};
  const receipt=str(input.f3).trim();
  return send("trips/"+hits[0].key+"/costs",{amountMinor:Math.round(amount*10**digits),currency,costCentreRef:centre,noteRef:receipt||null});
 },
 reasonCreate:b("the trip is found by its reference on the dispatch board; the hospital currency must be set in the hospital profile.","la course est retrouvée par sa référence sur le tableau de répartition ; la devise de l’hôpital doit être réglée dans le profil.")};

const VEHICLE_REFUSALS=["vehicle_check_required","vehicle_out_of_service","vehicle_fault_open","trip_already_started"];
/** Drawn register cases (V920): what the drawn forms record when the trip workflow needs a trip identifier and coded values. */
async function caseCall(path:string,payload?:Record<string,unknown>):Promise<CaseAnswer>{
 try{
  const res=await fetch(base+"registers/"+path,payload?{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf()},body:JSON.stringify(payload)}
   :{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(res.ok)return {ok:true,data:body};
  const error=body&&typeof body==="object"&&"error" in body?str((body as Record<string,unknown>).error):"request_failed";
  // These refusals are about the vehicle or the trip, not about the person's role: the form then shows their own words.
  return {ok:false,error,status:VEHICLE_REFUSALS.includes(error)?422:res.status};
 }catch{return {ok:false,error:"operations_unavailable",status:0};}
}
/** One command key per drawn write, kept until the service answers, so a retry after a lost reply makes no duplicate. */
const pending=new Map<string,string>();
/** One command of a register case, whose id is kept until a definite answer, so that a retry repeats the same command. */
const keyed=async(path:string,body:Record<string,unknown>)=>{
 const intent=path+"|"+JSON.stringify(body);
 const commandId=pending.get(intent)??crypto.randomUUID();
 pending.set(intent,commandId);
 const r=await caseCall(path,{commandId,...body});
 if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))pending.delete(intent);
 return r;
};
const io:CaseIO={
 list:screen=>caseCall(screen+"?limit=100"),
 steps:id=>caseCall("cases/"+id+"/steps"),
 create:body=>keyed("cases",{screen:body.screen,fields:body.fields,patientRef:body.patientRef}),
 step:(id,body)=>keyed("cases/"+id+"/step",body),
};
/**
 * Out of service and Return to service on the board are the fleet's own steps (V622), with the vehicle's current version. The board's vehicle
 * (telemetry item) and the fleet register's vehicle have different identifiers, so the fleet vehicle is found by its registration (the plate).
 */
const plate=(x:string)=>x.trim().toUpperCase().replace(/\s+/g," ");
/** Takes a vehicle out of service or back. The vehicle is found by its plate at that moment; an unknown plate changes nothing. */
const fleetStep=(action:"OUT"|"BACK")=>async(row:RegRow,input:Record<string,string|boolean>):Promise<ActResult>=>{
 const list=await rows("vehicles?limit=100",vehicleRow);
 if(list.phase!=="ready")return {ok:false,error:"vehicles_unavailable",status:0};
 const p=plate(row.v.f0??"");
 const v=p?list.rows.find(x=>plate(x.v.f0)===p):undefined;
 if(!v)return {ok:false,error:"vehicle_not_registered",status:404};
 return send("vehicles/"+v.key+"/step",{expectedVersion:v.version,action,note:note(input)});
};
/** Return to service: a reported fault is marked fixed (V622, the dispatcher's step, with the note), then the vehicle comes back from service. */
const returnToService=async(row:RegRow,input:Record<string,string|boolean>):Promise<ActResult>=>{
 const raw=row.raw as Record<string,unknown>,fault=str(raw.fault_check_id);
 if(fault){
  const r=await send("vehicle-checks/"+fault+"/step",{expectedVersion:Number(raw.fault_check_version),action:"FIXED",note:note(input)});
  if(!r.ok||str(raw.fleet_status)!=="OUT_OF_SERVICE")return r;
 }
 return fleetStep("BACK")(row,input);
};
/** Accepted requests that have no assignment yet, on the page where the dispatcher assigns: the number to write, the route and the destination. */
const assignWaiting:Connector={...assign,read:async()=>{
 const [base_,asked,given]=await Promise.all([assign.read!(),caseCall("trequest?limit=100"),caseCall("assign?limit=100")]);
 if(base_.phase!=="ready")return base_;
 if(!asked.ok||!given.ok||!Array.isArray(asked.data)||!Array.isArray(given.data))return {phase:"unavailable"};
 const taken=new Set((given.data as Record<string,unknown>[]).map(r=>str(r.source_case)));
 const waiting=(asked.data as Record<string,unknown>[]).filter(r=>str(r.status)==="PROGRESS"&&!taken.has(str(r.id))).map((r):RegRow=>{
  const f=(r.fields??{}) as Record<string,unknown>;
  return {id:short(r.id),key:str(r.id),st:"PROGRESS",raw:r,at:str(r.updated_at)||null,log:[],patientRef:str(r.patient_ref)||undefined,
   v:{f0:short(r.id),f1:"",f2:"",f3:[str(f.f1),str(f.f2)].filter(Boolean).join(" \u2192 "),f4:str(f.f2)}};
 });
 return {...base_,rows:[...waiting,...base_.rows]};
}};
/** Mark busy / Back and free: a manual availability (V921), with a reason when one is typed, shown on the board until the vehicle's next trip event. */
const availability=(value:"BUSY"|"FREE")=>async(row:RegRow,input:Record<string,string|boolean>):Promise<ActResult>=>
 send("vehicles/"+row.key+"/availability",{availability:value,reason:note(input)});
const boardWired:Connector={...board_,act:{a0:availability("BUSY"),a1:availability("FREE"),a2:fleetStep("OUT"),a3:returnToService}};
export const TRANSPORT:Connectors={board:boardWired,
 trequest:withPatient(withCases(trequest,"trequest",io,{patient:linkedPatient}),"f0"),
 assign:withCases(assignWaiting,"assign",io),
 trips:withCases(trips,"trips",io),
 exceptions:withCases(exceptions,"exceptions",io),
 fleet,checks,tripcost};
