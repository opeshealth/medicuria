/**
 * Referral-and-transport registers of drawing 17 for transport, joined to the transport service (operations proxy M25, /transport/...). Connected:
 * the dispatch board (vehicles and trips of one read), the open exceptions, and Resolve (an exception is resolved with a note, by a different
 * person from the one who raised it: the service refuses the same person). Requests, assignments, trip start, costs and vehicle checks are
 * recorded against a trip identifier and coded values the drawn forms do not carry. Fleet, vehicle checks and trip cost decisions use V622.
 */
import {b,first,getRows,phaseOf,short,str,upper,words} from "./connect-util";
import type {ActResult,Bi,Connector,Connectors,ReadResult,RegRow} from "./types";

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
  return {id:str(r.plate)||short(r.vehicle_id),key:str(r.vehicle_id),st:["OUT_OF_SERVICE","UNAVAILABLE","OFFLINE"].includes(s)?"OFF":["BUSY","ON_TRIP","ASSIGNED"].includes(s)||r.on_trip===true?"PROGRESS":"OK",raw:r,at:str(r.recorded_at)||null,log:[],
   v:{f0:str(r.plate),f1:"",f2:str(r.freshness)==="NO_FIX"?"":[str(r.latitude),str(r.longitude)].filter(Boolean).join(", "),f3:str(r.freshness)==="NO_FIX"?"":str(r.recorded_at).slice(11,16)}};
 }))};
const trequest:Connector={reasonAct:WHY,reasonCreate:WHY,classic,
 read:()=>board(d=>(d.trips??[]).map(r=>tripRow(r,TRIP_NEW.includes(upper(r.status))?"NEW":"PROGRESS",{f0:"",f1:str(r.origin_ref),f2:str(r.destination_ref),f3:"",f4:"",f5:""})))};
const assign:Connector={reasonAct:WHY,reasonCreate:WHY,classic,
 read:()=>board(d=>(d.trips??[]).filter(r=>!TRIP_NEW.includes(upper(r.status))).map(r=>tripRow(r,TRIP_SENT.includes(upper(r.status))?"OK":"SENT",{f0:str(r.title),f1:"",f2:"",f3:route(r),f4:str(r.destination_ref)})))};
const trips:Connector={reasonAct:WHY,reasonCreate:WHY,classic:"/workforce/transport/transport-execution-and-handover",
 read:()=>board(d=>(d.trips??[]).filter(r=>!TRIP_NEW.includes(upper(r.status))).map(r=>tripRow(r,TRIP_SENT.includes(upper(r.status))?"SENT":TRIP_DONE.includes(upper(r.status))?"DONE":"PROGRESS",{f0:str(r.title),f1:"",f2:"",f3:"",f4:""})))};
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
 reasonCreate:b("costs are added to one trip by its identifier (amount, currency, cost centre) from the trip on the working screen.","les coûts s’ajoutent à une course par son identifiant (montant, devise, centre de coût) depuis la course sur l’écran de travail.")};

export const TRANSPORT:Connectors={board:board_,trequest,assign,trips,exceptions,fleet,checks,tripcost};
