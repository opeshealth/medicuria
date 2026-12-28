/**
 * Registers of the device service: devices (Devices and gateways), enrolments (Device enrolment and mapping), associations (Patient and device
 * links) and quarantine (Device data held back).
 */
import {api as devices} from "../../../devices-and-gateways/client";
import type {Bi} from "../spec-types.ts";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {listOf,s,row,stateOf,when,UUID,type ReadResult,type Plain,type ActResult,type Binding,type R} from "./shared";
import {opsOnce} from "./operations-calls";

const dev=async(route:string,query:Record<string,string|number>={limit:100}):Promise<ReadResult>=>listOf(await devices<unknown>("GET",route,
  {query}) as unknown as Plain);
const DEVICES_WHY:Bi=["Device steps are made on the device screens with the service's own codes (decision, reason code, key); the drawn forms are not sent from here yet.",
 "Les étapes sur les appareils se font sur les écrans appareils avec les codes du service (décision, code de motif, clé) ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const devVer=new Map<string,number>();

/** A service reason code from the drawn reason: letters, digits and _.:/- only, at most 80 characters. */
const codeOf=(v:unknown)=>s(v).trim().replace(/\s+/g,"_").replace(/[^A-Za-z0-9_.:/-]/g,"").slice(0,80);
const devPost=async(route:string,body:Record<string,unknown>):Promise<ActResult>=>{
 const r=await devices<unknown>("POST",route,{body});return r.ok?{ok:true}:{ok:false,code:r.error};};

export const DEVICES:Binding={
 read:async()=>{
  const [d,g]=await Promise.all([dev("devices"),dev("gateways")]);
  if(!d.ok)return d;
  return {ok:true,missing:g.ok?undefined:["The gateways could not be read: only the devices are shown.","Les passerelles n’ont pas pu être lues : seuls les appareils sont affichés."],
   items:[...d.items.map(x=>({...(x as R),_kind:"device"})),...(g.ok?g.items.map(x=>({...(x as R),_kind:"gateway"})):[])]};
 },
 map:(r,ctx)=>r._kind==="gateway"
  ?row("g:"+s(r.gateway_id??r.gateway_ref),stateOf(r.status_code),
   {name:s(r.gateway_ref),loc:s(r.location_ref),fw:"",seen:when(r.reported_at,ctx.lang),net:word(ctx.lang,r.connectivity)},
   {title:s(r.gateway_ref),at:s(r.reported_at)})
  :(devVer.set("d:"+s(r.device_id),Number(r.version)),
   row("d:"+s(r.device_id),r.state==="QUARANTINED"?"HELD":stateOf(r.state),
    {name:s(r.vendor_ref)+" / "+s(r.model_ref)+" · "+s(r.serial_ref),loc:s(r.location_ref),fw:s(r.firmware_ref),seen:when(r.last_seen_at,ctx.lang),
     net:word(ctx.lang,r.connectivity)},{title:s(r.serial_ref),at:s(r.last_seen_at)})),
 why:DEVICES_WHY,
 acts:{
  /* Take out of use: RETIRE with the reason as the service's reason code (status only, never deleted). Gateways have no such step. */
  off:{check:v=>codeOf(v.why).length>=3?null:"reason",
   run:async (row,v)=>row.key.startsWith("d:")?devPost("devices/"+row.key.slice(2)+"/actions",
    {action:"RETIRE",expectedVersion:devVer.get(row.key)??0,reasonCode:codeOf(v.why),locationRef:null})
   /* A gateway has no retire step in the device service: Take out of use is recorded on its record (drawn steps, V1241). */
   :opsOnce("step|devices|"+row.key+"|off","admin-registers/devices/"+row.key+"/steps",
    {step:"off",currentState:row.st,values:{},reason:s(v.why).trim(),subjectActorId:null})
    .then((r):ActResult=>r.ok?{ok:true,shown:{label:"Record only — not carried out by the system / Enregistrement seulement — non exécuté par le système",
       value:"",note:"The gateway is not taken out of use by the system: the device service has no retire step for gateways. / La passerelle n’est pas retirée par le système."}}:r)}}
};
const devGateway=new Map<string,string>();

/** "Enrol a device" opens the working form of the page: an approved model, the serial number, the place and the gateway. */
export const ENROLMENTS:Binding={forms:true,
 /* Renew credentials: a device speaks through its gateway, so its credential is the gateway's signing key. The new public key is proposed to
    the device service and becomes active only when a second person approves it there (Gateway keys). */
 acts:{
  /* Test and send: the device is marked as mapped, which the service takes only with an approved mapping. */
  send:{noReason:true,about:["The device needs an approved mapping. Another person then puts it into use on Devices and gateways.","L’appareil doit avoir une correspondance approuvée. Une autre personne le met ensuite en service dans Appareils et passerelles."],
   run:async row=>devPost("devices/"+row.key+"/actions",{action:"MARK_MAPPED",expectedVersion:devVer.get("d:"+row.key)??0,reasonCode:null,locationRef:null})},
  /* Remove: the same step as Take out of use on Devices (status only, never deleted). */
  end:{check:v=>codeOf(v.why).length>=3?null:"reason",
   run:async (row,v)=>devPost("devices/"+row.key+"/actions",{action:"RETIRE",expectedVersion:devVer.get("d:"+row.key)??0,reasonCode:codeOf(v.why),locationRef:null})},
  cred:{noReason:true,add:[{k:"pub",en:"New gateway public key (Ed25519, base64) — becomes active after a second person approves it",
     fr:"Nouvelle clé publique de la passerelle (Ed25519, base64) — active après approbation par une seconde personne",type:"area",opts:"",req:true}],
  check:v=>/^[A-Za-z0-9+/=]{40,200}$/.test(s(v.pub).trim())?null:"pub",
  run:async (row,v)=>{const g=devGateway.get(row.key);if(!g||!UUID.test(g))return {ok:false,code:"no_gateway"};
   return devPost("gateways/"+g+"/keys",{publicKey:s(v.pub).trim()});}}},
 read:async()=>{const [d,m]=await Promise.all([dev("devices"),dev("models")]);if(!d.ok)return d;
  return {ok:true,items:d.items.map(x=>({...(x as R),_models:m.ok?m.items:[]}))};},
 map:(r,ctx)=>{const model=((r._models as R[])||[]).find(m=>s(m.model_ref)===s(r.model_ref)&&s(m.vendor_ref)===s(r.vendor_ref));
  devGateway.set(s(r.device_id),s(r.gateway_id));devVer.set("d:"+s(r.device_id),Number(r.version));
  return row(s(r.device_id),r.state==="PROPOSED"||r.state==="PENDING"?"SUBMITTED":r.state==="ENROLLED"||r.state==="MAPPED"?"DRAFT":stateOf(r.state),
   {serial:s(r.serial_ref),model:s(r.vendor_ref)+" / "+s(r.model_ref),proto:s(model?.protocol_ref),map:""},{title:s(r.serial_ref),at:s(r.last_seen_at),
    ...(r.state==="MAPPED"?{without:["send"]}:{})});},
 why:DEVICES_WHY
};

export const ASSOCIATIONS:Binding={working:["create"],
 read:()=>dev("associations"),
 map:(r,ctx)=>row(s(r.association_id),/* Waits for the check at the bedside. */r.state==="PENDING_VERIFICATION"?"DRAFT":stateOf(r.state),
  {patient:ctx.patient(r.patient_ref),device:s(r.device_label)||"",loc:s(r.location_ref),start:s(r.starts_at).slice(11,16)},
  {title:s(r.location_ref),at:s(r.starts_at)}),
 patientRefs:r=>[r.patient_ref],why:DEVICES_WHY,
 acts:{check:{noReason:true,run:async row=>devPost("associations/"+row.key+"/actions",{action:"VERIFY"})},
  end:{noReason:true,run:async row=>devPost("associations/"+row.key+"/actions",{action:"END"})}}
};

export const QUARANTINE:Binding={working:["fix"],
 read:()=>dev("readings",{limit:100,status:"QUARANTINED"}),
 map:(r,ctx)=>row(s(r.reading_id??r.id),"HELD",{raw:s(r.source_code),value:s(r.value_num)+" "+s(r.unit),clock:s(r.clock_skew_seconds),
   patient:ctx.patient(r.patient_ref),error:word(ctx.lang,r.quarantine_reason)},{title:s(r.source_code),at:s(r.device_time)}),
 patientRefs:r=>[r.patient_ref],why:DEVICES_WHY,
 acts:{drop:{check:v=>codeOf(v.why).length>=3?null:"reason",
   run:async (row,v)=>devPost("readings/"+row.key+"/review",{decision:"REJECT",associationId:null,noteCode:codeOf(v.why)})}}
};
