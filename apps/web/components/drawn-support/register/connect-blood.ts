/**
 * Blood bank registers (drawing 16) joined to the blood bank service (BFF /api/blood-bank/proxy). The service keeps units, laboratory results and
 * reactions; it keeps no donor and no ward request, so those two registers are not connected. Steps that need a coded reason, a staff member,
 * a scanned bag or a patient identifier the drawn form does not carry stay on the working screen (the "classic" link), never guessed.
 * M15 is a gated module: a 503 module_not_authorized reads as "not switched on", never as an empty list.
 */
import {api,type LabResult,type OpenReaction,type Unit} from "../../../lib/blood-bank/client";
import {b,day,fromClient,str,upper,words} from "./connect-util";
import {clientIntents,requestIntent} from "../../../lib/uuid";
import type {ActResult,Bi,Connector,Connectors,Input,RegRow} from "./types";

const UNITS=()=>api<Unit[]>("GET","units",{query:{limit:200}});
const base="/workforce/blood-bank";
const WHY_CODED:Bi=b("the blood bank service takes a coded reason (letters, digits and . _ : / -) and the unit's version, not a free note, and some steps also need a scanned bag or a named person. Use the working screen.",
 "le service de la banque de sang attend un motif codé (lettres, chiffres et . _ : / -) et la version de l’unité, pas une note libre ; certaines étapes demandent aussi un sac scanné ou une personne nommée. Utilisez l’écran de travail.");
const WHY_NONE:Bi=b("the blood bank service keeps no record of this register.","le service de la banque de sang ne tient aucun registre de ce type.");
const unitRow=(u:Unit,st:string,v:Record<string,string>):RegRow=>({id:u.unitRef,key:u.unitId,st,version:u.version,raw:u,patientRef:u.reservation?.patientRef,
 v:{...v},at:u.receivedAt,log:[]});
const expired=(u:Unit)=>u.expired===true;

const units:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.map(u=>{
  const s=upper(u.state);
  const st=expired(u)&&["AVAILABLE","RESERVED"].includes(s)?"ALERT":s==="AVAILABLE"||s==="RESERVED"?"OK":s==="RECEIVED"||s==="QUARANTINED"?"HELD":s==="DISCARDED"?"CLOSED":s==="RETURNED"?"ALERT":"PROGRESS";
  return unitRow(u,st,{f0:u.unitRef,f1:u.productCode,f2:u.groupCode,f3:day(u.expiresAt),f4:str(u.storageCode)});
 })),
 reasonAct:WHY_CODED,reasonCreate:b("a unit is received with its origin and expiry on the intake screen; the drawn form has no origin, and the service requires one.","une unité est reçue avec sa provenance et sa péremption à l’écran de réception ; le formulaire dessiné n’a pas de provenance, que le service exige."),
 classic:base+"/blood-unit-inventory?classic=1",
};
const intake:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.filter(u=>["RECEIVED","QUARANTINED"].includes(upper(u.state))).map(u=>
  unitRow(u,upper(u.state)==="RECEIVED"?"HELD":"PENDING",{f0:u.unitRef,f1:"",f2:day(u.receivedAt),f3:u.productCode,f4:u.groupCode,f5:str(u.storageCode)}))),
 reasonAct:WHY_CODED,reasonCreate:units.reasonCreate,classic:base+"/blood-unit-intake-and-screening?classic=1",
};
const labRow=(x:LabResult):RegRow=>({id:x.sampleRef,key:x.resultId,version:x.version,raw:x,patientRef:x.patientRef,at:x.recordedAt,
 st:x.status==="RECORDED"?"PENDING":x.status==="VERIFIED"?"OK":x.status==="REJECTED"?"REJECTED":"CLOSED",
 v:{f0:"",f1:x.sampleRef,f2:x.kind==="GROUPING"?str(x.groupCode):"",f3:str(x.unitRef),f4:str(x.resultCode),f5:day(x.validUntil)},
 log:[{at:x.recordedAt,by:x.recordedBy.slice(0,8).toUpperCase(),what:b(x.kind==="GROUPING"?"Blood group recorded":"Cross-match recorded","Groupe sanguin saisi")},
  ...(x.decidedAt?[{at:x.decidedAt,by:str(x.decidedBy).slice(0,8).toUpperCase(),what:b(x.status==="VERIFIED"?"Verified by a second person":"Decided","Validé par une deuxième personne")}]:[])]});
const verify=async(row:RegRow):Promise<ActResult>=>{
 const r=await api<unknown>("POST","lab-decision/"+row.key,{body:{expectedVersion:row.version,decision:"VERIFY"}});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
const compat:Connector={
 read:async()=>fromClient(await api<LabResult[]>("GET","lab-results",{query:{limit:200}}),l=>l.map(labRow)),
 act:{a0:verify},
 reasonAct:b("releasing a reservation is a step of the unit (it needs a coded reason); the second check is connected.","libérer une réservation est une étape de l’unité (motif codé requis) ; le double contrôle est connecté."),
 reasonCreate:b("the service records a cross-match against the patient and unit identifiers, which a typed record number cannot give.","le service enregistre l’épreuve avec les identifiants du patient et de l’unité, qu’un numéro de dossier saisi ne donne pas."),
 classic:base+"/compatibility-and-reservation?classic=1",
};
const issue:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.filter(u=>["RESERVED","ISSUED","RETURNED"].includes(upper(u.state))).map(u=>{
  const s=upper(u.state);
  return unitRow(u,s==="RESERVED"?"NEW":s==="ISSUED"?"SENT":"HELD",{f0:u.unitRef,f1:"",f2:"",f3:u.reservation?.issuedAt??"",f4:""});
 })),
 reasonAct:b("issuing needs the staff member who receives the unit and a transport reference; the drawn form has neither.","la délivrance exige l’agent qui reçoit l’unité et une référence de transport ; le formulaire dessiné n’a ni l’un ni l’autre."),
 reasonCreate:WHY_CODED,classic:base+"/blood-unit-issue-and-return?classic=1",
};
const verifyScreen:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.filter(u=>upper(u.state)==="ISSUED").map(u=>
  unitRow(u,(u.reservation?.bedsideChecksPassed??0)>=2?"OK":"PENDING",{f0:"",f1:u.unitRef,f2:"",f3:""}))),
 reasonAct:b("a bedside check records what was scanned on the bag and the wristband, which the drawn checkbox does not carry.","le contrôle au chevet enregistre ce qui est scanné sur la poche et le bracelet, ce que la case dessinée ne porte pas."),
 reasonCreate:b("a bedside check starts from the scan of the bag and the patient wristband.","le contrôle au chevet commence par le scan de la poche et du bracelet."),
 classic:base+"/bedside-transfusion-verification?classic=1",
};
const monitor:Connector={
 read:async()=>fromClient(await UNITS(),list=>list.filter(u=>upper(u.state)==="ADMINISTERED").map(u=>
  unitRow(u,u.reservation?.reactionOpen?"ALERT":"PROGRESS",{f0:"",f1:u.unitRef,f2:"",f3:"",f4:""}))),
 reasonAct:b("observations, completion and a reaction each need a coded value or a volume that the drawn form does not carry.","les constantes, la fin et la réaction demandent chacune une valeur codée ou un volume que le formulaire dessiné ne porte pas."),
 reasonCreate:b("a transfusion starts only after two passed bedside checks, on the bedside screen.","une transfusion ne commence qu’après deux contrôles au chevet réussis, sur l’écran du chevet."),
 classic:base+"/transfusion-monitoring-and-reaction?classic=1",
};
const reactions:Connector={
 read:async()=>fromClient(await api<OpenReaction[]>("GET","open-reactions"),l=>l.map(x=>({id:x.unitRef,key:x.unitId,version:x.version,raw:x,patientRef:x.patientRef,at:x.reportedAt,
  st:"OPEN",v:{f0:"",f1:x.unitRef,f2:[x.category?words(x.category):"",x.severity?words(x.severity):""].filter(Boolean).join(" · "),f3:""},
  log:x.reportedAt?[{at:x.reportedAt,by:str(x.reportedBy).slice(0,8).toUpperCase(),what:b("Reaction reported","Réaction signalée")}]:[]}))),
 reasonAct:b("the review of a reaction needs an imputability code, which the drawn form does not carry.","la revue d’une réaction exige un code d’imputabilité, que le formulaire dessiné ne porte pas."),
 reasonCreate:b("a reaction is reported from the open transfusion, with category, severity and onset.","une réaction est signalée depuis la transfusion en cours, avec catégorie, gravité et début."),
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
 reasonAct:WHY_CODED,reasonCreate:b("a discard is a step of the unit, with a coded reason, on the inventory screen.","une élimination est une étape de l’unité, avec un motif codé, sur l’écran de l’inventaire."),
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
 reasonCreate:b("blood is requested from the patient record by the doctor, with the patient, indication and consent.","le sang se demande depuis le dossier du patient par le médecin, avec le patient, l’indication et le consentement."),
};

export const BLOOD:Connectors={donors,intake,units,requests,compat,issue,verify:verifyScreen,monitor,reactions,discards};
