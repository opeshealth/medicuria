/**
 * What each drawn "My work" home of drawings 16 to 19 reads and how a row is shown. Only reads that already exist (the BFF routes the
 * workbenches use) are listed; a row's tone comes from its stored status, never from its wording (COLOURS.md). Nothing is invented: an area
 * whose read failed shows "Not read", never zero.
 */
import {Ambulance,Clock,Droplet,Eye,FolderCheck,Globe2,Hourglass,Send,Snowflake,TestTube,UserCheck,UtensilsCrossed,Inbox,CircleCheck} from "lucide-react";
import type {LucideIcon} from "lucide-react";

export type Both={en:string;fr:string};
export type Tone="rou"|"ok"|"warn"|"urg"|"crit"|"info"|"off";
export type Row=Record<string,unknown>;
export type Item={key:string;title:string;ref?:string;patientRef?:string;state:Both;tone:Tone;needs:boolean;urgent?:boolean;at?:string|null};
export type Data=Record<string,Row[]>;
export type Source={id:string;url:string};
export type Area={id:string;label:Both;icon:LucideIcon;target:string;sources:string[];pick:(d:Data)=>Item[]};
export type HomeSpec={id:string;dw:16|17|18|19;role:Both;first:Both;sources:Source[];areas:Area[]};

const b=(en:string,fr:string):Both=>({en,fr});
const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const upper=(v:unknown)=>str(v).toUpperCase();
const short=(v:unknown)=>str(v).slice(0,8).toUpperCase();
const KEYS=["items","rows","content","results","data","entries","cases","requests","orders","trips"];
/** The rows of a list answer (a bare array or an object holding one list); null when the body is not a recognisable list. */
export function rowsOf(body:unknown):Row[]|null{
 if(Array.isArray(body))return body as Row[];
 if(!body||typeof body!=="object")return null;
 const o=body as Row,k=KEYS.find(x=>Array.isArray(o[x]));
 return k?o[k] as Row[]:null;
}
const label=(r:Row)=>str(r.name)||str(r.title)||str(r.label)||str(r.patientLabel)||str(r.code)||str(r.type)||short(r.id??r.caseId);

const UNITS:Source={id:"units",url:"/api/blood-bank/proxy/units?limit=200"};
const REACTIONS:Source={id:"reactions",url:"/api/blood-bank/proxy/open-reactions"};
const unitTitle=(u:Row)=>str(u.unitRef)+" · "+str(u.productCode)+" "+str(u.groupCode);
const unit=(u:Row,state:Both,tone:Tone,needs:boolean,urgent=false):Item=>({key:str(u.unitId),title:unitTitle(u),ref:str(u.storageCode)||undefined,state,tone,needs,urgent,at:str(u.receivedAt)||null});
const blood:HomeSpec={id:"M15",dw:16,role:b("Blood bank technician","Technicien de banque de sang"),first:b("Blood unit inventory","Inventaire des unités de sang"),sources:[UNITS,REACTIONS],areas:[
 {id:"intake",label:b("Unit intake and screening","Réception et dépistage des unités"),icon:TestTube,target:"M15-S02",sources:["units"],
  pick:d=>d.units.filter(u=>upper(u.state)==="RECEIVED").map(u=>unit(u,b("Held","En attente"),"warn",true))},
 {id:"inventory",label:b("Blood unit inventory","Inventaire des unités de sang"),icon:Droplet,target:"M15-S01",sources:["units"],
  pick:d=>d.units.filter(u=>["AVAILABLE","QUARANTINED"].includes(upper(u.state))).map(u=>{
   const q=upper(u.state)==="QUARANTINED",x=u.expired===true;
   return unit(u,q?b("In quarantine","En quarantaine"):x?b("Expired","Expirée"):b("Available","Disponible"),q||x?"urg":"ok",q||x,q||x);})},
 {id:"issue",label:b("Issue and return","Délivrance et retour"),icon:Send,target:"M15-S04",sources:["units"],
  pick:d=>d.units.filter(u=>["RESERVED","RETURNED","ISSUED"].includes(upper(u.state))).map(u=>{
   const s=upper(u.state);
   return unit(u,s==="RESERVED"?b("Reserved","Réservée"):s==="RETURNED"?b("Returned","Retournée"):b("Issued","Délivrée"),s==="RETURNED"?"warn":"rou",s!=="ISSUED");})},
 {id:"reactions",label:b("Transfusion reactions","Réactions transfusionnelles"),icon:Eye,target:"/workforce/blood-bank/transfusion-reactions",sources:["reactions"],
  pick:d=>d.reactions.map(r=>{
   const grave=["LIFE_THREATENING","DEATH"].includes(upper(r.severity));
   return {key:str(r.unitId),title:str(r.unitRef)+" · "+str(r.productCode)+" "+str(r.groupCode),patientRef:str(r.patientRef),state:b("Open","Ouverte"),tone:grave?"crit":"urg",needs:true,urgent:true,at:str(r.reportedAt)||null} as Item;})},
]};

const CASES:Source={id:"cases",url:"/api/operations/proxy/M27/cases?limit=100"};
const body=(c:Row,state:Both,tone:Tone,needs:boolean):Item=>({key:str(c.caseId),title:str(c.currentStorage)||short(c.caseId),ref:short(c.caseId),state,tone,needs,at:str(c.receivedAt)||null});
const mortuary:HomeSpec={id:"M27",dw:16,role:b("Mortuary attendant","Agent de la morgue"),first:b("Mortuary register","Registre de la morgue"),sources:[CASES],areas:[
 {id:"register",label:b("Mortuary register","Registre de la morgue"),icon:Snowflake,target:"M27-S01",sources:["cases"],
  pick:d=>d.cases.filter(c=>upper(c.state)!=="RELEASED").map(c=>{const s=upper(c.state);
   return body(c,s==="RECEIVED"?b("Received","Reçu"):s==="IDENTIFIED"?b("Identified","Identifié"):s==="STORED"?b("Stored","En case"):s==="RELEASE_REVIEWED"?b("Release reviewed","Remise examinée"):b("Release authorised","Remise autorisée"),s==="RECEIVED"?"warn":s==="STORED"?"ok":"rou",s==="RECEIVED");})},
 {id:"custody",label:b("Storage and custody transfer","Stockage et transfert de garde"),icon:Clock,target:"M27-S03",sources:["cases"],
  pick:d=>d.cases.filter(c=>upper(c.state)==="IDENTIFIED").map(c=>body(c,b("To be stored","À mettre en case"),"warn",true))},
 {id:"release",label:b("Release review","Examen de la remise"),icon:Hourglass,target:"M27-S04",sources:["cases"],
  pick:d=>d.cases.filter(c=>upper(c.state)==="RELEASE_REVIEWED").map(c=>body(c,b("Waiting for a second person","En attente d’une deuxième personne"),"warn",true))},
 {id:"handover",label:b("Handover record","Registre des remises"),icon:FolderCheck,target:"M27-S05",sources:["cases"],
  pick:d=>d.cases.filter(c=>upper(c.state)==="RELEASE_AUTHORIZED").map(c=>body(c,b("Ready to hand over","Prêt à remettre"),"warn",true))},
]};

const REFERRALS:Source={id:"referrals",url:"/api/referrals/proxy/page?limit=100"};
const referral=(r:Row,state:Both,tone:Tone,needs:boolean,urgent=false):Item=>({key:str(r.id),title:str(r.recipient_facility),patientRef:str(r.patient_ref),ref:short(r.id),state,tone,needs,urgent,at:str(r.updated_at)||null});
const overdue=(r:Row)=>upper(r.status)==="SENT"&&!!str(r.response_deadline)&&Date.parse(str(r.response_deadline))<Date.now();
const GROUP=(s:string,list:string[])=>list.includes(s);
const referrals:HomeSpec={id:"M16",dw:17,role:b("Referral coordinator","Coordinateur des références"),first:b("Referral worklist","Liste des références"),sources:[REFERRALS],areas:[
 {id:"toSend",label:b("Referral preparation","Préparation des références"),icon:Send,target:"M16-S02",sources:["referrals"],
  pick:d=>d.referrals.filter(r=>GROUP(upper(r.status),["DRAFT","AUTHORIZED","REJECTED"])).map(r=>referral(r,upper(r.status)==="REJECTED"?b("Refused","Refusée"):upper(r.status)==="DRAFT"?b("Draft","Brouillon"):b("To send","À envoyer"),upper(r.status)==="REJECTED"?"urg":"warn",true,upper(r.status)==="REJECTED"))},
 {id:"waiting",label:b("Acceptance","Acceptation"),icon:Hourglass,target:"M16-S03",sources:["referrals"],
  pick:d=>d.referrals.filter(r=>upper(r.status)==="SENT").map(r=>referral(r,overdue(r)?b("Overdue","En retard"):b("Awaiting reply","En attente de réponse"),overdue(r)?"urg":"rou",overdue(r),overdue(r)))},
 {id:"accepted",label:b("Transition handover","Transmission du patient"),icon:UserCheck,target:"M16-S04",sources:["referrals"],
  pick:d=>d.referrals.filter(r=>upper(r.status)==="ACCEPTED").map(r=>referral(r,b("Accepted","Acceptée"),"ok",true))},
 {id:"followup",label:b("Follow-up and closure","Suivi et clôture"),icon:FolderCheck,target:"M16-S05",sources:["referrals"],
  pick:d=>d.referrals.filter(r=>GROUP(upper(r.status),["TRANSFERRED","ATTENDED"])).map(r=>referral(r,upper(r.status)==="ATTENDED"?b("Attended","Reçu en consultation"):b("Transferred","Transféré"),"rou",true))},
]};

const TRANSPORT:Source={id:"trips",url:"/api/operations/proxy/M25/items?limit=100"};
const trip=(r:Row,state:Both,tone:Tone,needs:boolean):Item=>({key:str(r.id)||str(r.recordId)||label(r),title:label(r),ref:short(r.id),state,tone,needs,at:str(r.updatedAt)||str(r.createdAt)||null});
const transport:HomeSpec={id:"M25",dw:17,role:b("Transport dispatcher","Régulateur des transports"),first:b("Transport dispatch board","Tableau de régulation"),sources:[TRANSPORT],areas:[
 {id:"requested",label:b("Dispatch board","Tableau de régulation"),icon:Ambulance,target:"M25-S01",sources:["trips"],
  pick:d=>d.trips.filter(r=>["REQUESTED","OPEN","PENDING","SCHEDULED"].includes(upper(r.status))).map(r=>trip(r,b("To dispatch","À affecter"),"warn",true))},
 {id:"active",label:b("Trips and handover","Courses et remise"),icon:Send,target:"M25-S04",sources:["trips"],
  pick:d=>d.trips.filter(r=>["DISPATCHED","ASSIGNED","ACCEPTED","EN_ROUTE","IN_TRANSIT","ARRIVING","ON_SITE","PICKED_UP"].includes(upper(r.status))).map(r=>trip(r,["DISPATCHED","ASSIGNED","ACCEPTED"].includes(upper(r.status))?b("Assigned","Affectée"):b("On the road","En route"),"rou",false))},
 {id:"history",label:b("Delays and exceptions","Retards et incidents"),icon:Clock,target:"M25-S05",sources:["trips"],
  pick:d=>d.trips.filter(r=>["COMPLETED","CLOSED","DELIVERED","CANCELLED"].includes(upper(r.status))).map(r=>trip(r,upper(r.status)==="CANCELLED"?b("Cancelled","Annulée"):b("Completed","Terminée"),upper(r.status)==="CANCELLED"?"off":"ok",false))},
]};

const WORKLIST:Source={id:"worklist",url:"/api/nutrition/proxy/worklist"};
const meal=(r:Row,state:Both,tone:Tone,needs:boolean,urgent=false):Item=>({key:str(r.patientRef),title:str(r.patientLabel)||"",patientRef:str(r.patientLabel)?undefined:str(r.patientRef),ref:[str(r.wardCode),str(r.bedCode)].filter(Boolean).join(" "),state,tone,needs,urgent,at:str(r.mealUpdatedAt)||null});
const nutrition:HomeSpec={id:"M26",dw:18,role:b("Dietitian","Diététicien"),first:b("Patients and diets","Patients et régimes"),sources:[WORKLIST],areas:[
 {id:"patients",label:b("Patients and diets","Patients et régimes"),icon:UtensilsCrossed,target:"M26-S01",sources:["worklist"],
  pick:d=>d.worklist.filter(r=>r.hasException===true||!str(r.orderId)).map(r=>r.hasException===true?meal(r,b("Needs attention","À vérifier"),"urg",true,true):meal(r,b("No diet order","Pas de régime prescrit"),"warn",true))},
 {id:"orders",label:b("Diet orders","Prescriptions diététiques"),icon:CircleCheck,target:"M26-S02",sources:["worklist"],
  pick:d=>d.worklist.filter(r=>!!str(r.orderId)&&r.hasException!==true).map(r=>meal(r,str(r.fastingReason)?b("Fasting","À jeun"):b("Ordered","Prescrit"),str(r.fastingReason)?"warn":"ok",false))},
]};

const SIGNALS:Source={id:"signals",url:"/api/programmes/proxy/sur/signals?status=OPEN&page=0&size=25"};
const APPS:Source={id:"apps",url:"/api/programmes/proxy/uhc/applications?status=SUBMITTED"};
const EXC:Source={id:"exc",url:"/api/programmes/proxy/exceptions?page=0&size=25"};
const prog=(r:Row,state:Both,tone:Tone,urgent=false):Item=>({key:str(r.id)||label(r),title:label(r),ref:short(r.id),state,tone,needs:true,urgent,at:str(r.updatedAt)||str(r.createdAt)||str(r.detectedAt)||null});
const programmes:HomeSpec={id:"programmes",dw:19,role:b("Programme lead","Responsable de programme"),first:b("Disease surveillance","Surveillance des maladies"),sources:[SIGNALS,APPS,EXC],areas:[
 {id:"signals",label:b("Case signals","Signaux de cas"),icon:Globe2,target:"/workforce/programmes/surveillance",sources:["signals"],
  pick:d=>d.signals.map(r=>prog(r,b("To review","À examiner"),"warn"))},
 {id:"apps",label:b("Coverage applications","Demandes de couverture"),icon:Inbox,target:"/workforce/programmes/universal-health-coverage",sources:["apps"],
  pick:d=>d.apps.map(r=>prog(r,b("Submitted","Soumise"),"rou"))},
 {id:"exceptions",label:b("Exchange errors","Erreurs d’échange"),icon:Eye,target:"/workforce/programmes/exchange/exceptions",sources:["exc"],
  pick:d=>d.exc.map(r=>prog(r,b("Open","Ouverte"),"urg",true))},
]};

const SPECS:Record<string,HomeSpec>={M15:blood,M27:mortuary,M16:referrals,M25:transport,M26:nutrition,programmes};
export const supportHomeFor=(workArea?:string|null):HomeSpec|null=>workArea&&Object.hasOwn(SPECS,workArea)?SPECS[workArea]:null;
export const SUPPORT_HOME_AREAS=Object.keys(SPECS);
