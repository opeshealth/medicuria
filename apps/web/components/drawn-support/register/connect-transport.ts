/**
 * Referral-and-transport registers of drawing 17 for transport, joined to the transport service (operations proxy M25, /transport/...). Connected:
 * the dispatch board (vehicles and trips of one read), the open exceptions, and Resolve (an exception is resolved with a note, by a different
 * person from the one who raised it: the service refuses the same person). Requests, assignments, trip start, costs and vehicle checks are
 * recorded against a trip identifier and coded values the drawn forms do not carry. Fleet, vehicle checks and trip cost decisions use V622.
 */
import {answerCode} from "../../../lib/answer-lost";
import {b,first,getRows,getTwice,phaseOf,short,str,upper,words} from "./connect-util";
import {withFollowers} from "./followed-by";
import {ofVehicle,type Read} from "./related";
import {answerWords,facilityDayText,moneyText,stateWords} from "./record-words";
import type {ActResult,Bi,Choices,Connector,Connectors,Extra,Field,Input,ReadResult,RegRow} from "./types";
import {currencyCodeNow} from "../../../lib/facility-currency";
import {typedMinor} from "../../../lib/typed-amount";
import {mayRead} from "../../../lib/app-shell/viewer-access";
import {facilityClock,facilityToday} from "../../../lib/facility-profile";
import {notFollowed} from "./known-values";
import {withCases,type CaseAnswer,type CaseIO} from "./connect-cases";
import {linkedPatient,withPatient} from "./patient-lookup";

const base="/api/operations/proxy/M25/transport/";
/** The code of a save: when its answer was lost it may be saved, and the page must not say "Not saved" (lib/answer-lost.ts). */
const lost=(code:string)=>answerCode("operations","POST","",code);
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
  const res=await getTwice(base+"board?limit=50");
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(!res.ok)return {phase:phaseOf(res.status,body&&typeof body==="object"&&"error" in body?str((body as Record<string,unknown>).error):"")};
  return body&&typeof body==="object"?{phase:"ready",rows:map(body as Board),cut:[(body as Board).trips,(body as Board).vehicles].some(x=>(x?.length??0)>=50)}:{phase:"unavailable"};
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
/** The desk's own list of trips. A person who may only ask (reception, a ward) is known not to read the board: it is then not asked, and says "denied". */
const trequest:Connector={reasonAct:WHY,reasonCreate:WHY,classic,
 read:async()=>!mayRead("transport")?{phase:"denied"}:board(d=>(d.trips??[]).map(r=>tripRow(r,TRIP_NEW.includes(upper(r.status))?"NEW":"PROGRESS",{f0:"",f1:str(r.origin_ref),f2:str(r.destination_ref),f3:"",f4:"",f5:""})))};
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
  return {ok:false,error:lost(code),status:res.status};
 }catch{return {ok:false,error:lost("operations_unavailable"),status:0};}
};
const exceptions:Connector={reasonCreate:WHY,reasonAct:b("escalation is raised from the trip with a coded kind; Resolve is connected.","l’escalade se fait depuis la course avec une nature codée ; Résoudre est connecté."),classic:"/workforce/transport/transport-history-and-exceptions",
 act:{a1:resolve},
 read:()=>readExceptions("OPEN",50)};
/** A delay that was resolved keeps its outcome; it names its trip by trip_ref. */
const readExceptions=(state:"OPEN"|"ALL",limit:number)=>getRows(base+"exceptions?state="+state+"&limit="+limit,rows=>rows.map(r=>({id:short(first(r,["exception_id","id"])),key:first(r,["exception_id","id"]),st:str(r.outcome)?"CLOSED":upper(r.state)==="ESCALATED"||upper(r.kind)==="ESCALATION"?"ALERT":"OPEN",raw:r,at:str(r.raised_at)||str(r.created_at)||null,log:[],
  v:{f0:short(r.trip_ref??r.trip_id),f1:first(r,["detail"])||words(str(r.kind)),f2:str(r.delay_minutes)}})));
/** Fleet, vehicle checks and trip costs (V622): the register lists and their steps, through the operations proxy. */
async function rows(path:string,map:(r:Record<string,unknown>)=>RegRow):Promise<ReadResult>{
 try{
  const res=await getTwice(base+path);
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(!res.ok)return {phase:phaseOf(res.status,body&&typeof body==="object"&&"error" in body?str((body as Record<string,unknown>).error):"")};
  return Array.isArray(body)?{phase:"ready",rows:(body as Record<string,unknown>[]).map(map)}:{phase:"unavailable"};
 }catch{return {phase:"unavailable"};}
}
/** One command key per write, kept until the service answers, so a retry after a lost reply makes no duplicate (a second vehicle check, a second vehicle). */
const pending=new Map<string,string>();
const settle=(intent:string,status:number)=>{if(status>=200&&status<500&&status!==401)pending.delete(intent);};
async function send(path:string,payload:Record<string,unknown>):Promise<ActResult>{
 const intent=path+"|"+JSON.stringify(payload),commandId=pending.get(intent)??crypto.randomUUID();
 pending.set(intent,commandId);
 try{
  const res=await fetch(base+path,{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf()},body:JSON.stringify({commandId,...payload})});
  settle(intent,res.status);
  if(res.ok)return {ok:true};
  let code="request_failed";try{const v=await res.json();if(v&&typeof v.error==="string")code=v.error;}catch{/* a refusal with no body */}
  return {ok:false,error:lost(code),status:res.status};
 }catch{return {ok:false,error:lost("operations_unavailable"),status:0};}
}
const note=(input:Record<string,string|boolean>)=>str(input.why).trim()||null;
const vehicleRow=(r:Record<string,unknown>):RegRow=>({id:str(r.registration),key:str(r.vehicleId),st:upper(r.status)==="OUT_OF_SERVICE"?"OFF":"OK",version:Number(r.version)||undefined,raw:r,
 at:str(r.createdAt)||null,log:[],v:{f0:str(r.registration),f1:upper(r.kind)==="AMBULANCE"?"Ambulance":"Utility",f2:str(r.insuranceUntil),f3:str(r.nextServiceOn)}});
const fleet:Connector={classic,
 // A date that has passed is said on the page of the vehicle too, not only when it is chosen for a trip.
 read:async()=>{const r=await rows("vehicles?limit=100",vehicleRow);return r.phase==="ready"?{...r,rows:r.rows.map(x=>{const {warn}=vehicleWarning(x.v,facilityToday());return warn?{...x,warning:{text:warn}}:x;})}:r;},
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
/** "Another person must do this" stands on the approval of a cost while the hospital asks for it (trip_cost_needs_second_person). Not read: it stands. */
const costChecker=(conn:Connector):Connector=>({...conn,read:async()=>{
 const [r,s]=await Promise.all([conn.read!(),fetch("/api/operations/proxy/M25/facility-settings",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
  .then(async x=>x.ok?await x.json() as {settings?:{key:string;value:unknown}[]}:null).catch(()=>null)]);
 const one=s?.settings?.find(x=>x.key==="trip_cost_needs_second_person")?.value===0;
 return one&&r.phase==="ready"?{...r,rows:r.rows.map(x=>({...x,onePerson:true}))}:r;
}});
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
  const amount=typedMinor(str(input.f2),currency);
  if(!ref||!amount.ok)return {ok:false,error:"invalid_amount",status:400};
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
  return send("trips/"+hits[0].key+"/costs",{amountMinor:amount.minor,currency,costCentreRef:centre,noteRef:receipt||null});
 },
 reasonCreate:b("the trip is found by its reference on the dispatch board; the hospital currency must be set in the hospital profile.","la course est retrouvée par sa référence sur le tableau de répartition ; la devise de l’hôpital doit être réglée dans le profil.")};

const VEHICLE_REFUSALS=["vehicle_check_required","vehicle_out_of_service","vehicle_fault_open","trip_already_started","vehicle_on_trip"];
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
  return {ok:false,error:payload?lost(error):error,status:VEHICLE_REFUSALS.includes(error.replace(/_reason$/,""))?422:res.status};
 }catch{return {ok:false,error:payload?lost("operations_unavailable"):"operations_unavailable",status:0};}
}
/** One command of a register case, whose id is kept until a definite answer, so that a retry repeats the same command. */
const keyed=async(path:string,body:Record<string,unknown>)=>{
 const intent=path+"|"+JSON.stringify(body);
 const commandId=pending.get(intent)??crypto.randomUUID();
 pending.set(intent,commandId);
 const r=await caseCall(path,{commandId,...body});
 settle(intent,r.ok?200:r.status);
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
/** The record a case is joined to. Null: it is joined to none, or could not be read. */
async function joined(raw:Record<string,unknown>|null):Promise<Record<string,unknown>|null>{
 const id=str(raw?.source_case);
 if(!id)return null;
 const r=await caseCall("cases/"+id);
 return r.ok&&r.data&&typeof r.data==="object"?r.data as Record<string,unknown>:null;
}
const NOT_READ=b("Not read","Non lu");
const REQUEST_LINES:[string,Bi][]=[["f1",b("Pickup","Lieu de prise en charge")],["f2",b("Destination","Destination")],["f3",b("Clinical needs","Besoins cliniques")],
 ["f4",b("Time wanted","Heure souhaitée")],["f5",b("Requester","Demandeur")]];
/** What the crew must know of the request: a line that could not be read is said, never left out. An emergency nobody answered counts as one. */
const requestLines=(request:Record<string,unknown>|null):Extra=>{
 const f=request?(request.fields??{}) as Record<string,unknown>:null,urgent=str(f?.f6);
 return [...REQUEST_LINES.map(([k,l]):[Bi,string|Bi]=>[l,f?str(f[k]):NOT_READ]),
  [b("Emergency","Urgence"),!f?NOT_READ:urgent==="No"?b("No","Non"):urgent==="Yes"?b("Yes","Oui"):b("Yes (not answered on the request)","Oui (sans réponse sur la demande)")]];
};
const rawOf=(row:RegRow)=>row.raw as Record<string,unknown>;
const assignmentFacts=async(row:RegRow):Promise<Extra>=>rawOf(row).screen==="assign"?requestLines(await joined(rawOf(row))):rawOf(row).screen==="trequest"?requestLines(rawOf(row)):[];
const tripFacts=async(row:RegRow):Promise<Extra>=>{
 // An assignment that waits for its trip stands in this list too: it is itself the record that names the vehicle and the crew.
 const given=rawOf(row).screen==="assign"?rawOf(row):await joined(rawOf(row)),f=given?(given.fields??{}) as Record<string,unknown>:null;
 return [[b("Vehicle","Véhicule"),f?str(f.f1):NOT_READ],[b("Crew","Équipage"),f?str(f.f2):NOT_READ],...requestLines(await joined(given))];
};
/** Who received the patient and when: kept on the handover step itself. */
const HANDOVER:Field[]=[{k:"h1",l:b("Received by","Reçu par"),t:"text",r:true},{k:"h2",l:b("Time","Heure"),t:"time",r:true}];
const handoverNote=(step:string,input:Input)=>step==="a2"?"Received by / Reçu par : "+str(input.h1).trim().slice(0,400)+", "+str(input.h2).trim():null;
/** The dates of a vehicle that have passed: its insurance ended, or its service is overdue. The last day itself still counts as good. */
export const vehicleDatesPassed=(v:Record<string,string>,today:string):Bi|undefined=>{
 const day=(x:string|undefined)=>x&&/^\d{4}-\d{2}-\d{2}/.test(x)&&x.slice(0,10)<today?facilityDayText(x.slice(0,10)):"";
 const ins=day(v.f2),svc=day(v.f3);
 if(!ins&&!svc)return undefined;
 return b([ins&&"the insurance ended on "+ins,svc&&"the service was due on "+svc].filter(Boolean).join(" and "),[ins&&"l’assurance a pris fin le "+ins,svc&&"la révision était prévue le "+svc].filter(Boolean).join(" et "));
};
const vehicleWarning=(v:Record<string,string>,today:string):{warn?:Bi}=>{const d=vehicleDatesPassed(v,today);
 return d?{warn:b("Check before it leaves: "+d.en+".","À vérifier avant le départ : "+d.fr+".")}:{};};
/** The vehicles offered for an assignment, those in service first. Another plate may be typed: the form then says that nothing is checked for it. */
const vehicleChoices=(list:ReadResult):Choices=>({f1:{
 list:list.phase==="ready"?[...list.rows].sort((x,y)=>Number(x.st==="OFF")-Number(y.st==="OFF")).map(x=>({v:x.v.f0,l:x.st==="OFF"?b("Out of service","Hors service"):x.v.f1==="Ambulance"?b("Ambulance","Ambulance"):b("Utility","Utilitaire"),...vehicleWarning(x.v,facilityToday())})):null,
 other:b("This vehicle is not in the fleet: its service state and faults are not checked.","Ce véhicule n’est pas dans le parc : son état et ses pannes ne sont pas contrôlés."),
 unread:b("The fleet could not be read. Type the registration carefully.","Le parc n’a pas pu être lu. Saisissez l’immatriculation avec soin.")}});
const NONE=b("","");
/** The only vehicle in service, already written; with several, the person chooses. */
const oneVehicle=(list:ReadResult,field:string):Record<string,string>=>{const free=list.phase==="ready"?list.rows.filter(x=>x.st!=="OFF"):[];return free.length===1?{[field]:free[0].v.f0}:{};};
/** The signed-in person's name from their own staff record; "" when it cannot be read (the requester is then typed, as before). */
async function myName():Promise<string>{
 try{
  const res=await fetch("/api/hr/proxy/me/profile",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  if(!res.ok)return "";
  const e=(await res.json() as {employment?:Record<string,unknown>|null})?.employment;
  return [str(e?.givenName).trim(),str(e?.familyName).trim()].filter(Boolean).join(" ");
 }catch{return "";}
}
/** Asking is open to the wards; the dispatch board is not. A person who only asks sees the own requests and no dispatcher's step. */
const askers=(conn:Connector):Connector=>({...conn,read:async()=>{
 const [own,desk,me]=await Promise.all([conn.read!(),trequest.read!(),myName()]);
 // The person who asks is the one signed in: already written, and it can be changed when somebody else asked.
 const ctx=me?{start:{f5:me}}:{};
 return own.phase==="ready"&&desk.phase==="denied"?{...own,ctx:{...ctx,ownOnly:true}}:own.phase==="ready"&&me?{...own,ctx:{...((own.ctx as object|undefined)??{}),...ctx}}:own;
}});
/** Accepted requests that have no assignment yet, on the page where the dispatcher assigns: the number to write, the route and the destination. */
const assignWaiting:Connector={...assign,read:async()=>{
 const [base_,asked,given,vehicles]=await Promise.all([assign.read!(),caseCall("trequest?limit=100"),caseCall("assign?limit=100"),rows("vehicles?limit=100",vehicleRow)]);
 if(base_.phase!=="ready")return base_;
 if(!asked.ok||!given.ok||!Array.isArray(asked.data)||!Array.isArray(given.data))return {phase:"unavailable"};
 const taken=new Set((given.data as Record<string,unknown>[]).map(r=>str(r.source_case)));
 const waiting=(asked.data as Record<string,unknown>[]).filter(r=>str(r.status)==="PROGRESS"&&!taken.has(str(r.id))).map((r):RegRow=>{
  const f=(r.fields??{}) as Record<string,unknown>;
  return {id:short(r.id),key:str(r.id),st:"PROGRESS",raw:r,at:str(r.updated_at)||null,log:[],patientRef:str(r.patient_ref)||undefined,
   v:{f0:short(r.id),f1:"",f2:"",f3:[str(f.f1),str(f.f2)].filter(Boolean).join(" \u2192 "),f4:str(f.f2)}};
 });
 // "New assignment" on a waiting request starts with its number, route and destination, so nothing is typed again.
 const fill=Object.fromEntries(waiting.map(x=>[x.key,{f0:x.v.f0,f3:x.v.f3,f4:x.v.f4}]));
 // The crews of the latest assignments can be chosen again. With one vehicle in service, it is already written.
 const crews=[...new Set((given.data as Record<string,unknown>[]).map(r=>str(((r.fields??{}) as Record<string,unknown>).f2).trim()).filter(Boolean))].slice(0,20);
 // "New assignment" at the top of the page: the waiting requests are offered by their number with their route, and the only one is already written.
 const requests:Choices=waiting.length?{f0:{list:waiting.map(x=>({v:x.v.f0,l:b(x.v.f3||"Waiting request",x.v.f3||"Demande en attente")})),
  other:b("This number is not a request that waits for an assignment. Check it against the list.","Ce numéro n’est pas une demande en attente d’affectation. Vérifiez-le dans la liste."),unread:NONE}}:{};
 const only=waiting.length===1?fill[waiting[0].key]:{};
 const choices:Choices={...requests,...vehicleChoices(vehicles),...(crews.length?{f2:{list:crews.map(c=>({v:c,l:b("Crew of an earlier trip","Équipage d’une course précédente")})),other:NONE,unread:NONE}}:{})};
 return {...base_,cut:!!base_.cut||asked.data.length>=100,rows:[...waiting,...base_.rows],ctx:{fill,choices,start:{...only,...oneVehicle(vehicles,"f1")}}};
}};
/** Trips a cost or an incident can be about: the newest first, by the number the trip pages show. */
async function tripChoices(field:string,other:Bi):Promise<Choices>{
 const r=await caseCall("trips?limit=100"),given=await caseCall("assign?limit=100");
 const plates=new Map((given.ok&&Array.isArray(given.data)?given.data as Record<string,unknown>[]:[]).map(x=>[str(x.id),str(((x.fields??{}) as Record<string,unknown>).f1)]));
 const l=(x:Record<string,unknown>)=>{const t=[plates.get(str(x.source_case)),str(((x.fields??{}) as Record<string,unknown>).f1)].filter(Boolean).join(" · ")||short(x.id);return b(t,t);};
 return {[field]:{list:r.ok&&Array.isArray(r.data)?(r.data as Record<string,unknown>[]).map(x=>({v:short(x.id),l:l(x)})):null,other,
  unread:b("The trips could not be read. Write the number carefully.","Les trajets n’ont pas pu être lus. Écrivez le numéro avec soin.")}};
}
/** A register whose create form offers choices read with its list. */
const offering=(conn:Connector,choices:()=>Promise<{choices:Choices;start?:Record<string,string>}>):Connector=>({...conn,read:async()=>{
 const [r,extra]=await Promise.all([conn.read!(),choices()]);
 return r.phase==="ready"?{...r,ctx:{...((r.ctx as object|undefined)??{}),...extra}}:r;
}});
/** Dispatched assignments that no trip follows yet stand first: "Start a trip" begins with the assignment and the time it is now. */
const tripsToStart=(conn:Connector):Connector=>({...conn,read:async()=>{
 const [r,given,gone]=await Promise.all([conn.read!(),caseCall("assign?limit=100"),caseCall("trips?limit=100")]);
 if(r.phase!=="ready"||!given.ok||!gone.ok||!Array.isArray(given.data)||!Array.isArray(gone.data))return r;
 const rows_=notFollowed(given.data as Record<string,unknown>[],"SENT",gone.data as Record<string,unknown>[]).map((x):RegRow=>{
  const f=(x.fields??{}) as Record<string,unknown>;
  return {id:short(x.id),key:str(x.id),st:"OK",raw:x,at:str(x.updated_at)||null,log:[],patientRef:str(x.patient_ref)||undefined,mark:b("Not started","Pas encore parti"),
   v:{f0:[short(x.id),str(f.f1),str(f.f4)].filter(Boolean).join(" · "),f1:"",f2:"",f3:"",f4:""}};
 });
 return {...r,cut:!!r.cut||given.data.length>=100,rows:[...rows_,...r.rows],ctx:{...((r.ctx as object|undefined)??{}),fill:Object.fromEntries(rows_.map(x=>[x.key,{f0:x.id}]))}};
}});
/** The arrival and the receiver are written by the steps "Arrived" and "Hand over patient": the trip shows them in its own columns, never an empty arrival. */
export const withArrival=(conn:Connector,clock:(at:number)=>string=facilityClock):Connector=>({...conn,read:async()=>{
 const r=await conn.read!();
 return r.phase!=="ready"?r:{...r,rows:r.rows.map(x=>{
  const raw=(x.raw??{}) as Record<string,unknown>,at=Date.parse(str(raw.arrived_at)),who=str(raw.handover_note).replace(/^Received by \/ Reçu par : /,"");
  return raw.screen!=="trips"?x:{...x,v:{...x.v,f2:x.v.f2||(Number.isNaN(at)?"":clock(at)),f4:who||x.v.f4}};})};
}});
const nowTime=()=>facilityClock(Date.now());
/** Mark busy / Back and free: a manual availability (V921), with a reason when one is typed, shown on the board until the vehicle's next trip event. */
const availability=(value:"BUSY"|"FREE")=>async(row:RegRow,input:Record<string,string|boolean>):Promise<ActResult>=>
 send("vehicles/"+row.key+"/availability",{availability:value,reason:note(input)});
const boardWired:Connector={...board_,quick:["a0","a1"],act:{a0:availability("BUSY"),a1:availability("FREE"),a2:fleetStep("OUT"),a3:returnToService}};
/** The rights the service asks for (TransportRegisterService, TransportFleetService): a step of another job is not offered, so nobody presses into a refusal. */
const DISPATCH="m25:dispatch",CREW="m25:respond",COST="m25:cost";
/** Every delay, the resolved ones too: the register shows only those still open. */
const everyDelay=withCases({read:()=>readExceptions("ALL",100)},"exceptions",io);
/** The page of a vehicle: its trips, checks, costs and delays, from the registers of the same desk. */
const vehicleFile=async(row:RegRow)=>{
 const read=async(id:"assign"|"trips"|"checks"|"tripcost"|"exceptions"):Promise<Read>=>{const r=await (id==="exceptions"?everyDelay:TRANSPORT[id]).read!().catch(()=>({phase:"unavailable"} as const));
  // An amount is read in the hospital's currency; the register shows it with the word "currency" in its heading.
  return id==="tripcost"&&r.phase==="ready"?{...r,rows:r.rows.map(x=>{const c=(x.raw??{}) as Record<string,unknown>;return {...x,v:{...x.v,amount:moneyText(c.amountMinor,c.currency)}};})}:r;};
 const [assign_,trips_,checks_,tripcost_,exceptions_]=await Promise.all([read("assign"),read("trips"),read("checks"),read("tripcost"),read("exceptions")]);
 return {related:ofVehicle(row.v.f0,{assign:assign_,trips:trips_,checks:checks_,tripcost:tripcost_,exceptions:exceptions_},stateWords,answerWords,facilityDayText)};
};
export const TRANSPORT:Connectors={board:{...boardWired,rights:{act:{a0:DISPATCH,a1:DISPATCH,a2:DISPATCH,a3:DISPATCH}}},
 trequest:{...withFollowers(askers(withPatient(withCases(trequest,"trequest",io,{patient:linkedPatient}),"f0")),["assign"],io),rights:{act:{a0:DISPATCH,a1:"m25:cancel"}},quick:["a0"],start:()=>({f4:nowTime()})},
 assign:{...withFollowers(withCases(assignWaiting,"assign",io,{facts:assignmentFacts}),["trips"],io),rights:{create:"m25:assign",act:{a0:CREW,a1:DISPATCH}},quick:["a1"]},
 trips:{...tripsToStart(withArrival(withCases(trips,"trips",io,{facts:tripFacts,note:handoverNote}))),rights:{create:CREW,act:{a0:"m25:track",a1:"m25:arrive",a2:"m25:handover"}},quick:["a1"],later:["f2","f3","f4"],start:()=>({f1:nowTime()}),actFields:(_row,step)=>step==="a2"?HANDOVER:[]},
 exceptions:{...offering(withCases(exceptions,"exceptions",io),async()=>({choices:await tripChoices("f0",NONE)})),rights:{create:CREW,act:{a0:"m25:escalate",a1:"m25:resolve"}},later:["f2"]},
 fleet:{...fleet,detail:vehicleFile,rights:{create:DISPATCH,act:{a0:DISPATCH,a1:DISPATCH}}},
 checks:{...offering(checks,async()=>{const v=await rows("vehicles?limit=100",vehicleRow);return {choices:{f0:{...vehicleChoices(v).f1,other:b("This vehicle is not in the fleet: add it there first.","Ce véhicule n’est pas dans le parc : ajoutez-le d’abord.")}},start:oneVehicle(v,"f0")};}),rights:{create:CREW,act:{a0:CREW,a1:CREW,a2:DISPATCH}}},
 tripcost:{...offering(costChecker(tripcost),async()=>({choices:await tripChoices("f0",b("This number is not among the latest trips.","Ce numéro n’est pas parmi les derniers trajets."))})),money:["f2"],rights:{create:COST,act:{a0:COST,a1:COST}}}};
