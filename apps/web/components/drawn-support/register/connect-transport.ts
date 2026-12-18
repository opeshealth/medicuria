/**
 * Referral-and-transport registers of drawing 17 for transport, joined to the transport service (operations proxy M25, /transport/...). Connected:
 * the dispatch board (vehicles and trips of one read), the open exceptions, and Resolve (an exception is resolved with a note, by a different
 * person from the one who raised it: the service refuses the same person). Requests, assignments, trip start, costs and vehicle checks are
 * recorded against a trip identifier and coded values the drawn forms do not carry; the vehicle register and the checks have no service yet.
 */
import {b,first,getRows,phaseOf,short,str,upper,words} from "./connect-util";
import type {ActResult,Bi,Connector,Connectors,ReadResult,RegRow} from "./types";

const base="/api/operations/proxy/M25/transport/";
const classic="/workforce/transport/transport-dispatch-board";
const WHY:Bi=b("the service records this against a trip identifier with coded values (event type, exception kind, cost centre) that the drawn form does not carry. Use the working screen.",
 "le service enregistre ceci sur un identifiant de course avec des valeurs codées (type d’événement, nature d’incident, centre de coût) que le formulaire dessiné ne porte pas. Utilisez l’écran de travail.");
const NONE:Bi=b("no service keeps this register yet.","aucun service ne tient encore ce registre.");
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
const fleet:Connector={reasonRead:b("the board gives each vehicle's plate and position; no service keeps type, insurance or service dates yet. The list below is the board's.","le tableau donne la plaque et la position de chaque véhicule ; aucun service ne tient encore le type, l’assurance ni les dates d’entretien. La liste ci-dessous est celle du tableau."),
 reasonAct:NONE,reasonCreate:NONE,classic,
 read:()=>board(d=>(d.vehicles??[]).map(r=>({id:str(r.plate)||short(r.vehicle_id),key:str(r.vehicle_id),st:["OUT_OF_SERVICE","UNAVAILABLE","OFFLINE"].includes(upper(r.vehicle_status))?"OFF":"OK",raw:r,at:null,log:[],v:{f0:str(r.plate),f1:"",f2:"",f3:""}})))};
const checks:Connector={reasonRead:NONE,reasonAct:NONE,reasonCreate:NONE};
const tripcost:Connector={reasonRead:b("costs are added to one trip by its identifier (amount, currency, cost centre); there is no list of costs to read yet.","les coûts s’ajoutent à une course par son identifiant (montant, devise, centre de coût) ; il n’existe pas encore de liste des coûts à lire."),reasonAct:WHY,reasonCreate:WHY,classic};

export const TRANSPORT:Connectors={board:board_,trequest,assign,trips,exceptions,fleet,checks,tripcost};
