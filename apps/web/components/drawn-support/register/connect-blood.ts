/**
 * Blood bank registers (drawing 16) joined to the blood bank service (BFF /api/blood-bank/proxy). The service keeps units, laboratory results and
 * reactions; it keeps no donor and no ward request, so those two registers are not connected. Steps that need a coded reason, a staff member,
 * a scanned bag or a patient identifier the drawn form does not carry stay on the working screen (the "classic" link), never guessed.
 * M15 is a gated module: a 503 module_not_authorized reads as "not switched on", never as an empty list.
 */
import {api,type LabResult,type OpenReaction,type Unit} from "../../../lib/blood-bank/client";
import {asRows,b,day,fromClient,str,upper,words} from "./connect-util";
import {csrfHeader} from "../../../lib/clinical-bff";
import {clientIntents,requestIntent,uuidV4} from "../../../lib/uuid";
import type {ActResult,Bi,Connector,Connectors,Input,RegRow} from "./types";

const UNITS=()=>api<Unit[]>("GET","units",{query:{limit:200}});
const base="/workforce/blood-bank";
const WHY_CODED:Bi=b("the blood bank service takes a coded reason (letters, digits and . _ : / -) and the unit's version, not a free note, and some steps also need a scanned bag or a named person. Use the working screen.",
 "le service de la banque de sang attend un motif codé (lettres, chiffres et . _ : / -) et la version de l’unité, pas une note libre ; certaines étapes demandent aussi un sac scanné ou une personne nommée. Utilisez l’écran de travail.");
const WHY_NONE:Bi=b("the blood bank service keeps no record of this register.","le service de la banque de sang ne tient aucun registre de ce type.");
const unitRow=(u:Unit,st:string,v:Record<string,string>):RegRow=>({id:u.unitRef,key:u.unitId,st,version:u.version,raw:u,patientRef:u.reservation?.patientRef,
 v:{...v},at:u.receivedAt,log:[]});
const expired=(u:Unit)=>u.expired===true;

/* ---------- Drawn create forms (V1260): each one is a call the blood bank service already checks. Nothing is guessed on the screen:
 * a unit is found by its exact number, a patient by the exact patient reference, a carrier among the staff on shift who may receive
 * custody. Grouping, crossmatch, compatibility, the independent receiver and the two bedside checks stay the service's checks. */
const fail=(error:string,status=400):ActResult=>({ok:false,error,status});
const done=(r:{ok:true}|{ok:false;error:string;status:number}):ActResult=>r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
/** Typed codes (unit, sample, box, place) keep their letters; spaces become "-" because the service takes codes without spaces. */
const codeOf=(v:unknown)=>str(v).trim().replace(/\s+/g,"-");
const PRODUCT:Record<string,string>={"Whole blood":"WHOLE_BLOOD","Red cells":"PACKED_RED_CELLS","Plasma":"PLASMA","Platelets":"PLATELETS"};
const URGENCY:Record<string,string>={"Routine":"ROUTINE","Urgent":"URGENT","Life-threatening":"EMERGENCY"};
const DISCARD_REASON:Record<string,string>={"Expired":"EXPIRED","Broken":"BROKEN","Screening positive":"SCREENING_POSITIVE","Returned warm":"RETURNED_WARM"};
const PATIENT_REF=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/** The patient named on the form: the patient reference scanned from the wristband, or the record number resolved through the M01
 * registry search; only an exact, single match is accepted (never a name guess, never the first of several). */
async function patientOf(v:unknown):Promise<string|null>{
 const x=str(v).trim();
 if(PATIENT_REF.test(x))return x.toLowerCase();
 if(x.length<2||x.length>80)return null;
 try{
  const res=await fetch("/api/registry/proxy/search",{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":uuidV4(),...csrfHeader()},body:JSON.stringify({query:x,limit:10})});
  if(!res.ok)return null;
  const body:unknown=await res.json();
  const rows=Array.isArray(body)?body:asRows(body)??[];
  const want=x.toUpperCase();
  const hits=(rows as Record<string,unknown>[]).filter(r=>[r.mrn,r.recordNumber].some(n=>typeof n==="string"&&n.trim().toUpperCase()===want));
  const id=hits.length===1?str(hits[0].patientId??hits[0].id).toLowerCase():"";
  return PATIENT_REF.test(id)?id:null;
 }catch{return null;}
}
/** A date field as an instant: the start of the day (collection) or its end (expiry, validity), in the device's time. */
const dayStart=(v:unknown)=>{const d=str(v);return /^\d{4}-\d{2}-\d{2}$/.test(d)?new Date(d+"T00:00:00").toISOString():null;};
const dayEnd=(v:unknown)=>{const d=str(v);return /^\d{4}-\d{2}-\d{2}$/.test(d)?new Date(d+"T23:59:59").toISOString():null;};
/** The unit with exactly this number (letters compared without case). */
async function unitByNumber(v:unknown):Promise<Unit|ActResult>{
 const want=codeOf(v).toUpperCase();
 if(!want)return fail("unit_number_required");
 const r=await UNITS();
 if(!r.ok)return {ok:false,error:r.error,status:r.status};
 const hit=r.data.filter(u=>u.unitRef.toUpperCase()===want);
 return hit.length===1?hit[0]:fail(hit.length?"unit_number_ambiguous":"unit_not_found",404);
}
const isUnit=(x:Unit|ActResult):x is Unit=>"unitId" in x;
/** The unit's reservation must be for the patient named on the form: a different patient stops here, before any call. */
const samePatient=(u:Unit,patient:string|null)=>!!patient&&u.reservation?.patientRef?.toLowerCase()===patient;
const unitStep=(u:Unit,action:string,extra:Record<string,unknown>={})=>sendOnce("action/"+u.unitId,{action,expectedVersion:u.version,...extra});

const units:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.map(u=>{
  const s=upper(u.state);
  const st=expired(u)&&["AVAILABLE","RESERVED"].includes(s)?"ALERT":s==="AVAILABLE"||s==="RESERVED"?"OK":s==="RECEIVED"||s==="QUARANTINED"?"HELD":s==="DISCARDED"?"CLOSED":s==="RETURNED"?"ALERT":"PROGRESS";
  return unitRow(u,st,{f0:u.unitRef,f1:u.productCode,f2:u.groupCode,f3:day(u.expiresAt),f4:str(u.storageCode)});
 })),
 // Add a unit (V1260): bag number, product, group and expiry as typed; the place is kept as the one intended at release; no origin on the form (NOT_RECORDED).
 create:async(input:Input):Promise<ActResult>=>{
  const expiresAt=dayEnd(input.f3),productCode=PRODUCT[str(input.f1)];
  if(!expiresAt||!productCode)return fail("invalid_blood_reference");
  return done(await sendOnce("receive",{unitRef:codeOf(input.f0),productCode,groupCode:str(input.f2),expiresAt,storageCode:codeOf(input.f4)||null}));
 },
 reasonAct:WHY_CODED,
 classic:base+"/blood-unit-inventory?classic=1",
};
const intake:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.filter(u=>["RECEIVED","QUARANTINED"].includes(upper(u.state))).map(u=>
  unitRow(u,upper(u.state)==="RECEIVED"?"HELD":"PENDING",{f0:str(u.originRef)||u.unitRef,f1:"",f2:day(u.receivedAt),f3:u.productCode,f4:u.groupCode,f5:str(u.storageCode)||str(u.intakeStorageCode)}))),
 // Receive a unit (V1260): the service gives the local unit number and the expiry from the facility's shelf life for the product.
 create:async(input:Input):Promise<ActResult>=>{
  const collectedAt=dayStart(input.f1),productCode=PRODUCT[str(input.f2)];
  if(!collectedAt||!productCode)return fail("invalid_blood_reference");
  return done(await sendOnce("receive",{originRef:codeOf(input.f0),collectedAt,productCode,groupCode:str(input.f3),storageCode:codeOf(input.f4)||null}));
 },
 reasonAct:WHY_CODED,classic:base+"/blood-unit-intake-and-screening?classic=1",
};
const labRow=(x:LabResult):RegRow=>({id:x.sampleRef,key:x.resultId,version:x.version,raw:x,patientRef:x.patientRef,at:x.recordedAt,
 st:x.status==="RECORDED"?"PENDING":x.status==="VERIFIED"?"OK":x.status==="REJECTED"?"REJECTED":"CLOSED",
 v:{f0:"",f1:x.sampleRef,f2:x.kind==="GROUPING"?str(x.groupCode):"",f3:str(x.unitRef),f4:str(x.resultCode),f5:day(x.validUntil)},
 log:[{at:x.recordedAt,by:x.recordedBy.slice(0,8).toUpperCase(),what:(x.kind==="GROUPING"?b("Blood group recorded","Groupe sanguin saisi"):b("Cross-match recorded","Épreuve de compatibilité saisie"))},
  ...(x.decidedAt?[{at:x.decidedAt,by:str(x.decidedBy).slice(0,8).toUpperCase(),what:(x.status==="VERIFIED"?b("Verified by a second person","Validé par une deuxième personne"):b("Decided","Décidé"))}]:[])]});
const verify=async(row:RegRow):Promise<ActResult>=>{
 const r=await api<unknown>("POST","lab-decision/"+row.key,{body:{expectedVersion:row.version,decision:"VERIFY"}});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
const compat:Connector={
 read:async()=>fromClient(await api<LabResult[]>("GET","lab-results",{query:{limit:200}}),l=>l.map(labRow)),
 act:{a0:verify},
 reasonAct:b("releasing a reservation is a step of the unit (it needs a coded reason); the second check is connected.","libérer une réservation est une étape de l’unité (motif codé requis) ; le double contrôle est connecté."),
 // New cross-match: the patient's group and the crossmatch are two laboratory results; each counts only after a second person verifies it.
 create:async(input:Input):Promise<ActResult>=>{
  const patientRef=await patientOf(input.f0),validUntil=dayEnd(input.f5),sampleRef=codeOf(input.f1);
  if(!patientRef)return fail("patient_not_found_exactly");
  if(!validUntil||!sampleRef)return fail("invalid_blood_reference");
  const u=await unitByNumber(input.f3);if(!isUnit(u))return u;
  const g=await sendOnce("lab-results",{kind:"GROUPING",patientRef,groupCode:str(input.f2),sampleRef,validUntil});
  if(!g.ok)return done(g);
  return done(await sendOnce("lab-results",{kind:"CROSSMATCH",patientRef,unitId:u.unitId,resultCode:str(input.f4)==="Compatible"?"COMPATIBLE":"INCOMPATIBLE",sampleRef,validUntil}));
 },
 classic:base+"/compatibility-and-reservation?classic=1",
};
const issue:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.filter(u=>["RESERVED","ISSUED","RETURNED"].includes(upper(u.state))).map(u=>{
  const s=upper(u.state);
  return unitRow(u,s==="RESERVED"?"NEW":s==="ISSUED"?"SENT":"HELD",{f0:u.unitRef,f1:"",f2:"",f3:u.reservation?.issuedAt??"",f4:""});
 })),
 reasonAct:b("issuing needs the staff member who receives the unit and a transport reference; the drawn form has neither.","la délivrance exige l’agent qui reçoit l’unité et une référence de transport ; le formulaire dessiné n’a ni l’un ni l’autre."),
 // Issue a unit: the reserved unit to an independent receiver on shift (the carrier), with the transport box. The service re-checks
 // grouping, crossmatch and compatibility at this moment. The issue time is the service's clock.
 create:async(input:Input):Promise<ActResult>=>{
  const patient=await patientOf(input.f1);if(!patient)return fail("patient_not_found_exactly");
  const u=await unitByNumber(input.f0);if(!isUnit(u))return u;
  if(!samePatient(u,patient))return fail("patient_does_not_match_reservation",409);
  const carrier=str(input.f2).trim().toLowerCase();
  if(carrier.length<8)return fail("custody_receiver_required");
  const rs=await api<{receiverId:string}[]>("GET","custody-receivers");
  if(!rs.ok)return {ok:false,error:rs.error,status:rs.status};
  const who=rs.data.filter(x=>x.receiverId.toLowerCase().startsWith(carrier));
  if(who.length!==1)return fail(who.length?"custody_receiver_ambiguous":"custody_receiver_not_on_shift",409);
  return done(await unitStep(u,"ISSUE",{receiverId:who[0].receiverId,transportRef:codeOf(input.f4)}));
 },
 classic:base+"/blood-unit-issue-and-return?classic=1",
};
const verifyScreen:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.filter(u=>upper(u.state)==="ISSUED").map(u=>
  unitRow(u,(u.reservation?.bedsideChecksPassed??0)>=2?"OK":"PENDING",{f0:"",f1:u.unitRef,f2:"",f3:""}))),
 reasonAct:b("a bedside check records what was scanned on the bag and the wristband, which the drawn checkbox does not carry.","le contrôle au chevet enregistre ce qui est scanné sur la poche et le bracelet, ce que la case dessinée ne porte pas."),
 // Start a check: one bedside check by the signed-in nurse, with the bag number and patient reference as scanned. A second, different
 // person must pass the same check; a mismatch is recorded and stops the transfusion (service rule).
 create:async(input:Input):Promise<ActResult>=>{
  const patient=await patientOf(input.f0);if(!patient)return fail("patient_not_found_exactly");
  const u=await unitByNumber(input.f1);if(!isUnit(u))return u;
  return done(await unitStep(u,"BEDSIDE_CHECK",{scannedUnitRef:codeOf(input.f1),scannedPatientRef:patient}));
 },
 classic:base+"/bedside-transfusion-verification?classic=1",
};
const monitor:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.filter(u=>upper(u.state)==="ADMINISTERED").map(u=>
  unitRow(u,u.reservation?.reactionOpen?"ALERT":"PROGRESS",{f0:"",f1:u.unitRef,f2:"",f3:"",f4:""}))),
 reasonAct:b("observations, completion and a reaction each need a coded value or a volume that the drawn form does not carry.","les constantes, la fin et la réaction demandent chacune une valeur codée ou un volume que le formulaire dessiné ne porte pas."),
 // Start a transfusion: needs two passed bedside checks (service), then the observations before are kept as the first observation.
 create:async(input:Input):Promise<ActResult>=>{
  const patient=await patientOf(input.f0);if(!patient)return fail("patient_not_found_exactly");
  const u=await unitByNumber(input.f1);if(!isUnit(u))return u;
  if(!samePatient(u,patient))return fail("patient_does_not_match_reservation",409);
  const started=await unitStep(u,"ADMINISTER");
  if(!started.ok)return done(started);
  const before=[str(input.f2).trim()?"Start "+str(input.f2).trim():"",str(input.f3).trim()].filter(Boolean).join(" · ").slice(0,500);
  return before?done(await unitStep({...u,version:(started.data as Unit|null)?.version??u.version+1},"RECORD_OBSERVATION",{observationCode:"PRE_TRANSFUSION",note:before})):{ok:true};
 },
 classic:base+"/transfusion-monitoring-and-reaction?classic=1",
};
const reactions:Connector={
 read:async()=>fromClient(await api<OpenReaction[]>("GET","open-reactions"),l=>l.map(x=>({id:x.unitRef,key:x.unitId,version:x.version,raw:x,patientRef:x.patientRef,at:x.reportedAt,
  st:"OPEN",v:{f0:"",f1:x.unitRef,f2:[x.category?words(x.category):"",x.severity?words(x.severity):""].filter(Boolean).join(" · "),f3:""},
  log:x.reportedAt?[{at:x.reportedAt,by:str(x.reportedBy).slice(0,8).toUpperCase(),what:b("Reaction reported","Réaction signalée")}]:[]}))),
 reasonAct:b("the review of a reaction needs an imputability code, which the drawn form does not carry.","la revue d’une réaction exige un code d’imputabilité, que le formulaire dessiné ne porte pas."),
 // Report a reaction on the running transfusion: category and grade are left for the physician's review (NOT_YET_KNOWN, NOT_YET_GRADED).
 create:async(input:Input):Promise<ActResult>=>{
  const patient=await patientOf(input.f0);if(!patient)return fail("patient_not_found_exactly");
  const u=await unitByNumber(input.f1);if(!isUnit(u))return u;
  if(!samePatient(u,patient))return fail("patient_does_not_match_reservation",409);
  const note=("Signs: "+str(input.f2).trim()+"\nAction taken: "+str(input.f3).trim()).slice(0,500);
  return done(await unitStep(u,"REPORT_REACTION",{reaction:{category:"NOT_YET_KNOWN",severity:"NOT_YET_GRADED",signs:[],onsetAt:new Date().toISOString(),transfusionStopped:true,note}}));
 },
 classic:base+"/transfusion-monitoring-and-reaction?classic=1",
};
/** One command id per intent (route + inputs + row version): a retry after a lost or 5xx answer resends the same id, so the service replays
 * the first answer instead of refusing with stale_version; a definite answer settles it. */
const sendOnce=async(route:string,body:Record<string,unknown>)=>{
 const intent=requestIntent("POST","M15/"+route,body);
 const r=await api<unknown>("POST",route,{body:{commandId:clientIntents.id(intent),...body}});
 clientIntents.settle(intent,r.status);
 return r;
};
const discards:Connector={
 read:async()=>fromClient(await api<Unit[]>("GET","units",{query:{limit:200,state:"DISCARDED"}}),l=>l.filter(u=>upper(u.state)==="DISCARDED").map(u=>
  unitRow(u,"DONE",{f0:u.unitRef,f1:""}))),
 create:async(input:Input):Promise<ActResult>=>{
  const reasonCode=DISCARD_REASON[str(input.f1)];if(!reasonCode)return fail("invalid_blood_reference");
  const u=await unitByNumber(input.f0);if(!isUnit(u))return u;
  return done(await unitStep(u,"DISCARD",{reasonCode}));
 },
 reasonAct:WHY_CODED,
 classic:base+"/blood-unit-inventory?classic=1",
};
/** Donors and collection (V621, GET/POST M15/donors, POST M15/donors/{id}/step). Eligibility is judged by the service against the facility's donor limits. */
type Donor={donorId:string;donorRef:string;name:string;sex:string;ageYears:number;telephone?:string|null;screeningAnswers:string;haemoglobinGdl:number;status:string;
 bagRef?:string|null;deferralReason?:string|null;version:number;createdAt?:string};
const DONOR_ST:Record<string,string>={REGISTERED:"NEW",ELIGIBLE:"PROGRESS",COLLECTED:"DONE",DEFERRED:"REJECTED"};
const donorStep=(action:string)=>async(row:RegRow,input:Input):Promise<ActResult>=>{
 const r=await sendOnce("donor-step/"+row.key,{expectedVersion:row.version,action,reason:str(input.why).trim()||null});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
const donors:Connector={
 read:async()=>fromClient(await api<Donor[]>("GET","donors",{query:{limit:200}}),l=>l.map(x=>({id:x.donorRef,key:x.donorId,st:DONOR_ST[upper(x.status)]??"NEW",version:x.version,raw:x,
  at:x.createdAt??null,log:[],v:{f0:x.name,f1:upper(x.sex)==="MALE"?"Male":"Female",f2:String(x.ageYears),f3:str(x.telephone),f4:x.screeningAnswers,f5:String(x.haemoglobinGdl),f6:str(x.bagRef)}}))),
 create:async(input:Input):Promise<ActResult>=>{
  const r=await sendOnce("donors",{name:str(input.f0).trim(),sex:str(input.f1)==="Male"?"MALE":"FEMALE",ageYears:Number(input.f2),
   telephone:str(input.f3).trim()||null,screeningAnswers:str(input.f4).trim(),haemoglobinGdl:Number(input.f5),bagRef:str(input.f6).trim()||null});
  return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
 },
 act:{a0:donorStep("ELIGIBLE"),a1:donorStep("COLLECT"),a2:donorStep("DEFER")},
 // Correct details (V780): only the fields that changed are sent; sex, age, haemoglobin and answers only before eligibility (service rule).
 correct:async(row:RegRow,input:Input):Promise<ActResult>=>{
  const was=row.v,body:Record<string,unknown>={expectedVersion:row.version,reason:str(input.why).trim()};
  const changed=(k:string)=>str(input[k]).trim()!==str(was[k]).trim();
  if(changed("f0"))body.name=str(input.f0).trim();
  if(changed("f1"))body.sex=str(input.f1)==="Male"?"MALE":"FEMALE";
  if(changed("f2"))body.ageYears=Number(input.f2);
  if(changed("f3"))body.telephone=str(input.f3).trim();
  if(changed("f4"))body.screeningAnswers=str(input.f4).trim();
  if(changed("f5"))body.haemoglobinGdl=Number(input.f5);
  const r=await sendOnce("donor-correction/"+row.key,body);
  return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
 },
 reasonAct:b("eligibility is checked by the service against the hospital's donor age and haemoglobin limits; collection uses the bag number written when the donor was registered.",
  "l’aptitude est vérifiée par le service selon les limites d’âge et d’hémoglobine de l’hôpital ; le prélèvement utilise le numéro de poche saisi à l’enregistrement du donneur."),
};
/** Ward and doctor blood requests (V600/V630, GET/POST M15/requests through the blood bank proxy). */
type BloodReq={requestId:string;patientRef:string;product:string;units:number;urgency:string;indication:string;status:string;version:number;requestedBy?:string;createdAt?:string;decidedAt?:string|null;refusalReason?:string|null};
const REQ_ST:Record<string,string>={REQUESTED:"NEW",ACKNOWLEDGED:"PROGRESS",CROSSMATCHED:"PROGRESS",RESERVED:"PROGRESS",ISSUED:"PROGRESS",CLOSED:"DONE",CANCELLED:"REJECTED",REFUSED:"REJECTED"};
const reqDecide=(action:string)=>async(row:RegRow,input?:Record<string,string|boolean>):Promise<ActResult>=>{
 const reason=action==="REFUSE"?str(input?.why).trim():undefined;
 const r=await sendOnce("request-decision/"+row.key,{expectedVersion:row.version,action,...(reason!==undefined?{reason}:{})});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
const requests:Connector={
 read:async()=>fromClient(await api<BloodReq[]>("GET","requests",{query:{limit:200}}),l=>l.map(x=>({id:x.requestId.slice(0,8).toUpperCase(),key:x.requestId,st:REQ_ST[upper(x.status)]??"NEW",
  version:x.version,raw:x,patientRef:x.patientRef,at:x.createdAt??null,log:x.refusalReason?[{at:x.decidedAt??null,what:b("Cannot supply","Indisponible"),note:x.refusalReason}]:[],
  v:{f0:"",f1:"",f2:words(x.product),f3:String(x.units),f4:words(x.urgency),f5:x.indication,f6:str(x.requestedBy).slice(0,8).toUpperCase()}}))),
 act:{a0:reqDecide("ACKNOWLEDGE"),a1:reqDecide("CLOSE"),a2:reqDecide("REFUSE")},
 reasonAct:b("a request is closed once its units are issued; only the person who asked can cancel it, from the patient record.","une demande se clôt une fois les poches délivrées ; seul le demandeur peut l’annuler, depuis le dossier du patient."),
 // Request blood: ward and prescriber travel with the indication. Consent is claimed only when the requester ticks "Transfusion consent
 // obtained" (owner decision 2026-12-19); while the hospital requires consent (M15 blood_request_consent_required) an unticked request is refused.
 create:async(input:Input):Promise<ActResult>=>{
  const patientRef=await patientOf(input.f0);if(!patientRef)return fail("patient_not_found_exactly");
  const product=PRODUCT[str(input.f2)],urgency=URGENCY[str(input.f4)];
  if(!product||!urgency)return fail("invalid_blood_action");
  const indication=[str(input.f5).trim(),"Ward: "+str(input.f1).trim(),"Prescriber: "+str(input.f6).trim()].join("\n").slice(0,1000);
  return done(await sendOnce("requests",{patientRef,product,units:Number(input.f3),urgency,indication,consentRecorded:input.f7===true}));
 },
};

export const BLOOD:Connectors={donors,intake,units,requests,compat,issue,verify:verifyScreen,monitor,reactions,discards};
