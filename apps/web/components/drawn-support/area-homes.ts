/**
 * What each drawn "My work" home of drawings 16 to 19 reads and how a row is shown. Only reads that already exist (the BFF routes the
 * workbenches use) are listed; a row's tone comes from its stored status, never from its wording (COLOURS.md). Nothing is invented: an area
 * whose read failed shows "Not read", never zero.
 */
import {Activity,Ambulance,ArrowLeftRight,Banknote,BookOpen,Check,ChefHat,CircleAlert,Clipboard,Clock,Droplet,Eye,FileBadge,FileCheck,FilePlus,FileText,FlaskConical,FolderCheck,Gavel,Globe2,HeartHandshake,IdCard,Inbox,Landmark,ListChecks,Map as MapIcon,PhoneCall,ReceiptText as Receipt,RefreshCw,Replace,Route,ScanLine,Send,ShieldCheck,TestTubeDiagonal,TriangleAlert,Truck,Users,Utensils} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {NEXT,pressFor,pressHref} from "./one-press";
import {productWords} from "../../lib/blood-bank/bedside";

export type Both={en:string;fr:string};
export type Tone="rou"|"ok"|"warn"|"urg"|"crit"|"info"|"off";
export type Row=Record<string,unknown>;
export type Item={key:string;title:string;/** Said after the title, in the reader's language. */what?:Both;ref?:string;patientRef?:string;state:Both;tone:Tone;needs:boolean;urgent?:boolean;at?:string|null;
 /** The form of this very item, when it is not a record of the page of its area (a patient without a diet order opens the order form for that patient). */
 to?:string};
export type Data=Record<string,Row[]>;
export type Source={id:string;url:string;/** A rule of the hospital, not a list: when it cannot be read the home says nothing and keeps the stricter words. */quiet?:boolean};
/** off: the drawn area has no service behind it yet; its tile keeps its drawn place and says "Not connected", never a made-up count. */
export type Area={id:string;label:Both;icon:LucideIcon;target:string;sources:string[];pick:(d:Data)=>Item[];off?:boolean;
 /** The items are not records of the page they open: without an address of its own ("to") an item leads to the list. */
 listOnly?:boolean};
export type HomeSpec={id:string;dw:16|17|18|19;role:Both;first:Both;sources:Source[];areas:Area[];
 /** One more button beside the two quick ones: opens the empty form of that page in one press. The page checks the right to it. */
 form?:{label:Both;icon:LucideIcon;target:string}};

const b=(en:string,fr:string):Both=>({en,fr});
const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const upper=(v:unknown)=>str(v).toUpperCase();
const short=(v:unknown)=>str(v).slice(0,8).toUpperCase();
const KEYS=["items","rows","content","results","data","entries","cases","requests","orders","trips","settings"];
/** The rows of a list answer (a bare array or an object holding one list); null when the body is not a recognisable list. */
export function rowsOf(body:unknown):Row[]|null{
 if(Array.isArray(body))return body as Row[];
 if(!body||typeof body!=="object")return null;
 const o=body as Row,k=KEYS.find(x=>Array.isArray(o[x]));
 return k?o[k] as Row[]:null;
}
const label=(r:Row)=>str(r.name)||str(r.title)||str(r.label)||str(r.patientLabel)||str(r.code)||str(r.type)||short(r.id??r.caseId);

const UNITS:Source={id:"units",url:"/api/blood-bank/proxy/units?limit=200&open=true"};
const REACTIONS:Source={id:"reactions",url:"/api/blood-bank/proxy/open-reactions"};
const REQUESTS:Source={id:"bloodRequests",url:"/api/blood-bank/proxy/requests?limit=200"};
const DONORS:Source={id:"donors",url:"/api/blood-bank/proxy/donors?limit=200"};
const unitTitle=(u:Row)=>str(u.unitRef)+" · "+str(u.groupCode);
/** The product in words of both languages, written after the bag number. */
const product=(u:Row):Both=>b(productWords(u.productCode,"en"),productWords(u.productCode,"fr"));
const unit=(u:Row,state:Both,tone:Tone,needs:boolean,urgent=false):Item=>({key:str(u.unitId),title:unitTitle(u),what:product(u),ref:str(u.storageCode)||undefined,state,tone,needs,urgent,at:str(u.receivedAt)||null});
const blood:HomeSpec={id:"M15",dw:16,role:b("Blood bank technician","Technicien de banque de sang"),first:b("Donors and collection","Donneurs et collecte"),sources:[UNITS,REACTIONS,DONORS,REQUESTS],
 form:{label:b("Issue unit","Délivrer une poche"),icon:Send,target:"M15-S04"},areas:[
 // Drawing 16 menu order of the technician: Donors and collection, Unit intake and screening, Blood unit inventory (the hero and the first tiles follow it).
 {id:"donors",label:b("Donors and collection","Donneurs et collecte"),icon:HeartHandshake,target:"/workforce/blood-bank/donors-and-collection",sources:["donors"],
  pick:d=>d.donors.filter(x=>["REGISTERED","ELIGIBLE"].includes(upper(x.status))).map(x=>({key:str(x.donorId),title:str(x.donorRef),
   state:upper(x.status)==="ELIGIBLE"?b("Eligible, to collect","Apte, à prélever"):b("Waiting for eligibility","Aptitude à noter"),tone:"warn" as Tone,needs:true,urgent:false,at:str(x.createdAt)||null}))},
 {id:"intake",label:b("Unit intake and screening","Réception et dépistage"),icon:FlaskConical,target:"M15-S02",sources:["units"],
  pick:d=>d.units.filter(u=>upper(u.state)==="RECEIVED").map(u=>unit(u,b("Held","En attente"),"warn",true))},
 {id:"inventory",label:b("Blood unit inventory","Stock de sang"),icon:Droplet,target:"M15-S01",sources:["units"],
  pick:d=>d.units.filter(u=>["AVAILABLE","QUARANTINED"].includes(upper(u.state))).map(u=>{
   const q=upper(u.state)==="QUARANTINED",x=u.expired===true;
   return unit(u,q?b("In quarantine","En quarantaine"):x?b("Expired","Expirée"):b("Available","Disponible"),q||x?"urg":"ok",q||x,q||x);})},
 // Requests from doctors and wards: new ones wait for an answer, accepted ones for their blood.
 {id:"requests",label:b("Blood requests","Demandes de sang"),icon:Clipboard,target:"/workforce/blood-bank/blood-requests",sources:["bloodRequests"],
  pick:d=>d.bloodRequests.filter(x=>["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED","ISSUED"].includes(upper(x.status))).map(x=>{
   const isNew=upper(x.status)==="REQUESTED",urgent=["URGENT","EMERGENCY"].includes(upper(x.urgency));
   return {key:str(x.requestId),title:short(x.requestId),patientRef:str(x.patientRef)||undefined,ref:short(x.requestId),state:isNew?b("New","Nouveau"):b("In progress","En cours"),tone:urgent&&isNew?"urg":isNew?"warn":"rou",needs:true,urgent:urgent&&isNew,at:str(x.createdAt)||null} as Item;})},
 {id:"issue",label:b("Issue and return","Délivrance et retour"),icon:Send,target:"M15-S04",sources:["units"],
  pick:d=>d.units.filter(u=>["RESERVED","RETURNED","ISSUED"].includes(upper(u.state))).map(u=>{
   const s=upper(u.state);
   return unit(u,s==="RESERVED"?(u.reservation as Row|null|undefined)?.holdEnded===true?b("Reservation ended","Réservation terminée"):b("Reserved","Réservée"):s==="RETURNED"?b("Returned","Retournée"):b("Issued","Délivrée"),s==="RETURNED"||s==="RESERVED"&&(u.reservation as Row|null|undefined)?.holdEnded===true?"warn":"rou",s!=="ISSUED");})},
 {id:"reactions",label:b("Transfusion reactions","Réactions transfusionnelles"),icon:TriangleAlert,target:"/workforce/blood-bank/transfusion-reactions",sources:["reactions"],
  pick:d=>d.reactions.map(r=>{
   const grave=["LIFE_THREATENING","DEATH"].includes(upper(r.severity));
   return {key:str(r.unitId),title:unitTitle(r),what:product(r),patientRef:str(r.patientRef),state:b("Open","Ouverte"),tone:grave?"crit":"urg",needs:true,urgent:true,at:str(r.reportedAt)||null} as Item;})},
]};

const CASES:Source={id:"cases",url:"/api/operations/proxy/M27/cases?limit=100"};
const body=(c:Row,state:Both,tone:Tone,needs:boolean):Item=>({key:str(c.caseId),title:str(c.currentStorage)||short(c.caseId),ref:short(c.caseId),state,tone,needs,at:str(c.receivedAt)||null});
// The drawn mortuary registers (M27, V940), where intakes, moves, releases and handovers are saved; the evidence cases above stay beside them.
const INTAKES:Source={id:"intakes",url:"/api/operations/proxy/M27/registers?kind=INTAKE&limit=200"};
const MOVES:Source={id:"moves",url:"/api/operations/proxy/M27/registers?kind=MOVE&limit=200"};
const RELEASES:Source={id:"releases",url:"/api/operations/proxy/M27/registers?kind=RELEASE&limit=200"};
const HANDOVERS:Source={id:"handovers",url:"/api/operations/proxy/M27/registers?kind=HANDOVER&limit=200"};
const registered=(r:Row,state:Both,tone:Tone,needs:boolean):Item=>({key:str(r.recordId),title:str(r.identifiedName)||str((r.fields as Row|null|undefined)?.name)||str(r.recordRef),ref:str(r.recordRef)||undefined,state,tone,needs,at:str(r.updatedAt)||null});
/** Releases that already have a handover record. */
const handedOver=(d:Data)=>new Set(d.handovers.map(h=>str(h.releaseRecordId)));
const mortuary:HomeSpec={id:"M27",dw:16,role:b("Mortuary attendant","Agent de la morgue"),first:b("Mortuary register","Registre de la morgue"),sources:[CASES,INTAKES,MOVES,RELEASES,HANDOVERS],areas:[
 {id:"register",label:b("Mortuary register","Registre de la morgue"),icon:BookOpen,target:"M27-S01",sources:["cases","intakes"],
  pick:d=>d.cases.filter(c=>upper(c.state)!=="RELEASED").map(c=>{const s=upper(c.state);
   return body(c,s==="RECEIVED"?b("Received","Reçu"):s==="IDENTIFIED"?b("Identified","Identifié"):s==="STORED"?b("Stored","En case"):s==="RELEASE_REVIEWED"?b("Release reviewed","Remise examinée"):b("Release authorised","Remise autorisée"),s==="RECEIVED"?"warn":s==="STORED"?"ok":"rou",s==="RECEIVED");}).concat(
   d.intakes.filter(r=>upper(r.status)==="DONE"&&upper(r.identification)==="UNIDENTIFIED"&&!str(r.handedOverAt)).map(r=>registered(r,b("In progress","En cours"),"rou",true)))},
 // Second line of the drawn menu. A new intake is counted here only, so it shows once in Work waiting.
 {id:"intake",label:b("Mortuary intake","Admission à la morgue"),icon:FilePlus,target:"M27-S02",sources:["intakes"],
  pick:d=>d.intakes.filter(r=>upper(r.status)==="NEW").map(r=>registered(r,b("New","Nouveau"),"warn",true))},
 {id:"custody",label:b("Storage and custody transfer","Conservation et transferts"),icon:ArrowLeftRight,target:"M27-S03",sources:["cases","moves"],
  pick:d=>d.cases.filter(c=>upper(c.state)==="IDENTIFIED").map(c=>body(c,b("To be stored","À mettre en case"),"warn",true)).concat(d.moves.filter(r=>upper(r.status)==="PENDING").map(r=>registered(r,b("Waiting for a second person","En attente d’une deuxième personne"),"warn",true)))},
 {id:"release",label:b("Release review","Autorisation de sortie"),icon:ShieldCheck,target:"M27-S04",sources:["cases","releases"],
  pick:d=>d.cases.filter(c=>upper(c.state)==="RELEASE_REVIEWED").map(c=>body(c,b("Waiting for a second person","En attente d’une deuxième personne"),"warn",true)).concat(
   d.releases.filter(r=>upper(r.status)==="PENDING").map(r=>registered(r,b("Documents to check","Pièces à vérifier"),"warn",true)),
   d.releases.filter(r=>upper(r.status)==="PROGRESS").map(r=>registered(r,b("Waiting for a second person","En attente d’une deuxième personne"),"warn",true)))},
 {id:"handover",label:b("Handover record","Remise du corps"),icon:FileBadge,target:"M27-S05",sources:["cases","releases","handovers"],
  pick:d=>d.cases.filter(c=>upper(c.state)==="RELEASE_AUTHORIZED").map(c=>body(c,b("Ready to hand over","Prêt à remettre"),"warn",true)).concat(
   d.releases.filter(r=>upper(r.status)==="OK"&&!handedOver(d).has(str(r.recordId))).map(r=>registered(r,b("Ready to hand over","Prêt à remettre"),"warn",true)),
   d.handovers.filter(r=>upper(r.status)==="NEW").map(r=>registered(r,b("To sign","À signer"),"warn",true)))},
]};

/** Records made on the drawn forms of drawing 17 (register cases): the same rows the person's register page shows, with their drawn states. */
const form=(area:"referrals"|"insurance"|"transport",screen:string):Source=>({id:"form-"+screen,
 url:(area==="transport"?"/api/operations/proxy/M25/transport/registers/":"/api/"+area+"/proxy/registers/")+screen+"?limit=100"});
const formField=(r:Row,k:string)=>str((r.fields as Row|undefined)?.[k]);
const FORM_STATE:Record<string,[Both,Tone]>={NEW:[b("New","Nouveau"),"warn"],OPEN:[b("Open","Ouvert"),"warn"],PENDING:[b("Waiting for a second person","En attente"),"warn"],OK:[b("Accepted","Accepté"),"ok"],
 PROGRESS:[b("In progress","En cours"),"rou"],SENT:[b("Sent","Envoyé"),"rou"],REJECTED:[b("Refused","Refusé"),"urg"],ALERT:[b("Needs action now","Urgent"),"urg"]};
/** Form records in the given states; "needs" says which of them wait for this person. title: the field that names the record. */
const forms=(rows:Row[],states:string[],title:string,needs:(s:string)=>boolean):Item[]=>rows.filter(r=>states.includes(upper(r.status))).map(r=>{
 const s=upper(r.status),[state,tone]=FORM_STATE[s]??[b(s,s),"rou" as Tone];
 return {key:"form-"+str(r.id),title:formField(r,title)||short(r.id),ref:short(r.id),patientRef:str(r.patient_ref)||undefined,state,tone,needs:needs(s),urgent:s==="ALERT",at:str(r.updated_at)||null};
});
const always=()=>true,never=()=>false;
/** Records of one register that the next register does not follow yet: each waits for the person who writes that next record. */
const toFollow=(from:Row[],state:string,next:Row[],title:string,word:Both):Item[]=>{
 // A record made before the registers were joined carries only the typed number of the one it follows: it counts too.
 const taken=new Set(next.map(r=>str(r.source_case))),typed=new Set(next.filter(r=>!str(r.source_case)).map(r=>formField(r,"f0").trim().slice(0,8).toUpperCase()));
 return forms(from.filter(r=>!taken.has(str(r.id))&&!typed.has(str(r.id).slice(0,8).toUpperCase())),[state],title,always).map(i=>({...i,key:"start-"+i.key,state:word,tone:"warn"}));
};
const REFERRALS:Source={id:"referrals",url:"/api/referrals/proxy/page?limit=100"};
/** Referrals other hospitals sent here: they wait for this hospital's answer. */
const RECEIVED:Source={id:"received",url:"/api/referrals/proxy/received?limit=100"};
const F_RPREP=form("referrals","rprep"),F_RACCEPT=form("referrals","raccept"),F_RHAND=form("referrals","rhandover"),F_RFOLLOW=form("referrals","rfollow");
const toAnswer=(d:Data)=>d.received.filter(r=>upper(r.status)==="SENT"&&!str(r.receiver_answer)).map((r):Item=>{
 const high=["URGENT","EMERGENCY"].includes(upper(r.raised_urgency)||upper(r.urgency))||overdue(r);
 return {key:"in-"+str(r.id),title:str(r.from_facility),patientRef:str(r.patient_ref),ref:short(r.id),state:b("To answer","À traiter"),tone:high?"urg":"warn",needs:true,urgent:high,at:str(r.updated_at)||null};
});
const referral=(r:Row,state:Both,tone:Tone,needs:boolean,urgent=false):Item=>({key:str(r.id),title:str(r.recipient_facility),patientRef:str(r.patient_ref),ref:short(r.id),state,tone,needs,urgent,at:str(r.updated_at)||null});
const overdue=(r:Row)=>upper(r.status)==="SENT"&&!!str(r.response_deadline)&&Date.parse(str(r.response_deadline))<Date.now();
const GROUP=(s:string,list:string[])=>list.includes(s);
const referrals:HomeSpec={id:"M16",dw:17,role:b("Referral coordinator","Coordinatrice des références"),first:b("Referral worklist","Références à traiter"),sources:[REFERRALS,RECEIVED,F_RPREP,F_RACCEPT,F_RHAND,F_RFOLLOW],areas:[
 // Drawing 17 coordinator menu starts with the Referral worklist (rworklist): referrals other hospitals sent here that wait for this hospital's answer.
 // They used to be counted under Acceptance; they are now counted here only, so each item shows once in Work waiting.
 {id:"worklist",label:b("Referral worklist","Références à traiter"),icon:ListChecks,target:"M16-S01",sources:["received"],pick:d=>toAnswer(d)},
 {id:"toSend",label:b("Referral preparation","Préparer une référence"),icon:FileText,target:"M16-S02",sources:["referrals","form-rprep"],
  pick:d=>[...forms(d["form-rprep"],["NEW","PENDING"],"f1",always),...d.referrals.filter(r=>GROUP(upper(r.status),["DRAFT","AUTHORIZED","REJECTED"])).map(r=>referral(r,upper(r.status)==="REJECTED"?b("Refused","Refusée"):upper(r.status)==="DRAFT"?b("Draft","Brouillon"):b("To send","À envoyer"),upper(r.status)==="REJECTED"?"urg":"warn",true,upper(r.status)==="REJECTED"))]},
 {id:"waiting",label:b("Acceptance","Acceptation"),icon:Check,target:"M16-S03",sources:["referrals","received","form-raccept"],
  pick:d=>[...forms(d["form-raccept"],["PENDING"],"f0",always),...d.referrals.filter(r=>upper(r.status)==="SENT").map(r=>referral(r,overdue(r)?b("Overdue","En retard"):b("Awaiting reply","En attente de réponse"),overdue(r)?"urg":"rou",overdue(r),overdue(r)))]},
 {id:"accepted",label:b("Transition handover","Transmission au départ"),icon:Ambulance,target:"M16-S04",sources:["referrals","form-rhandover"],
  pick:d=>[...forms(d["form-rhandover"],["NEW","SENT"],"f4",always),...d.referrals.filter(r=>upper(r.status)==="ACCEPTED").map(r=>referral(r,b("Accepted","Acceptée"),"ok",true))]},
 {id:"followup",label:b("Follow-up and closure","Suivi et clôture"),icon:RefreshCw,target:"M16-S05",sources:["referrals","form-rfollow"],
  pick:d=>[...forms(d["form-rfollow"],["OPEN","ALERT"],"f0",always),...d.referrals.filter(r=>GROUP(upper(r.status),["TRANSFERRED","ATTENDED"])).map(r=>referral(r,upper(r.status)==="ATTENDED"?b("Attended","Reçu en consultation"):b("Transferred","Transféré"),"rou",true))]},
]};

const TRANSPORT:Source={id:"trips",url:"/api/operations/proxy/M25/items?limit=100"};
const F_TREQ=form("transport","trequest"),F_ASSIGN=form("transport","assign"),F_TRIPS=form("transport","trips"),F_EXC=form("transport","exceptions");
/** Trips of the working screen only: the same list also carries audit records of the registers, which are nobody's work. */
const tripsOf=(d:Data)=>d.trips.filter(r=>{const t=upper(r.recordType??r.record_type);return !t||t==="TRIP";});
const trip=(r:Row,state:Both,tone:Tone,needs:boolean):Item=>({key:str(r.id)||str(r.recordId)||label(r),title:label(r),ref:short(r.id),state,tone,needs,at:str(r.updatedAt)||str(r.createdAt)||null});
/** Dispatched assignments with no trip yet: the trip page starts them. */
const toStart=(d:Data)=>toFollow(d["form-assign"],"SENT",d["form-trips"],"f1",b("Not started","Pas encore parti"));
/** Requests the dispatcher accepted that no assignment follows yet. */
const waitingAssignment=(d:Data):Item[]=>{
 const taken=new Set(d["form-assign"].map(r=>str(r.source_case)));
 return forms(d["form-trequest"].filter(r=>!taken.has(str(r.id))),["PROGRESS"],"f2",always).map(i=>({...i,key:"assign-"+i.key,state:b("To assign","À affecter"),tone:"warn"}));
};
/** Vehicle checks and trip costs of the fleet registers (V622), read through the operations proxy as the register pages read them. */
const CHECKS:Source={id:"checks",url:"/api/operations/proxy/M25/transport/vehicle-checks?limit=100"};
const COSTS:Source={id:"costs",url:"/api/operations/proxy/M25/transport/costs?limit=100"};
/** A new check waits for its signature; a reported fault (FAULT) is the dispatcher's to fix and is urgent: the vehicle must not go out. */
const checksArea:Area={id:"checks",label:b("Vehicle checks","Contrôles du véhicule"),icon:ListChecks,target:"/workforce/transport/vehicle-checks",sources:["checks"],
 pick:d=>d.checks.filter(r=>["NEW","FAULT"].includes(upper(r.status))).map((r):Item=>{const fault=upper(r.status)==="FAULT";
  return {key:"check-"+str(r.checkId),title:str(r.registration)||short(r.checkId),ref:short(r.checkId),state:fault?b("Fault reported","Panne signalée"):b("To sign","À signer"),
   tone:fault?"urg":"warn",needs:true,urgent:fault,at:str(r.createdAt)||null};})};
/** A trip cost waits for the director's approval (second person); the crew and dispatcher see it as waiting, the director as work to do. */
const costItems=(d:Data,needs:boolean):Item[]=>d.costs.filter(r=>upper(r.decision||"PENDING")==="PENDING").map(r=>({key:"cost-"+str(r.costId),title:short(r.tripId),ref:short(r.costId),
 state:b("Waiting for approval","En attente d’approbation"),tone:"warn" as Tone,needs,at:str(r.recordedAt)||null}));
const costsArea=(needs:boolean):Area=>({id:"tripcost",label:b("Trip costs","Coûts des trajets"),icon:Banknote,target:"/workforce/transport/trip-costs",sources:["costs"],pick:d=>costItems(d,needs)});
const transport:HomeSpec={id:"M25",dw:17,role:b("Transport dispatcher","Régulateur"),first:b("Dispatch board","Tableau de régulation"),sources:[TRANSPORT,F_TREQ,F_ASSIGN,F_TRIPS,F_EXC,CHECKS,COSTS],areas:[
 {id:"requested",listOnly:true,label:b("Dispatch board","Tableau de régulation"),icon:MapIcon,target:"/workforce/transport/dispatch-board",sources:["trips"],
  pick:d=>tripsOf(d).filter(r=>["REQUESTED","OPEN","PENDING","SCHEDULED"].includes(upper(r.status))).map(r=>trip(r,b("To dispatch","À affecter"),"warn",true))},
 // Drawing 17 (dispatcher menu: board trequest assign trips exceptions fleet tripcost): the 2nd and 3rd tiles are Transport requests and Dispatch assignment (W4, 18 Dec).
 {id:"trequest",label:b("Transport requests","Demandes de transport"),icon:PhoneCall,target:"/workforce/transport/transport-requests",sources:["trips","form-trequest"],
  pick:d=>[...forms(d["form-trequest"],["NEW","PROGRESS"],"f2",s=>s==="NEW"),...tripsOf(d).filter(r=>!["COMPLETED","CLOSED","DELIVERED","CANCELLED"].includes(upper(r.status))).map(r=>trip(r,b("Open","Ouverte"),"rou",false))]},
 {id:"assign",label:b("Dispatch assignment","Affectation"),icon:Route,target:"/workforce/transport/dispatch-assignment",sources:["trips","form-trequest","form-assign"],
  pick:d=>[...waitingAssignment(d),...forms(d["form-assign"],["NEW","OK"],"f1",always),...tripsOf(d).filter(r=>["DISPATCHED","ASSIGNED","ACCEPTED"].includes(upper(r.status))).map(r=>trip(r,b("Assigned","Affectée"),"rou",false))]},
 {id:"active",label:b("Trips and handover","Trajets et remise"),icon:Truck,target:"/workforce/transport/trips-and-handover",sources:["trips","form-assign","form-trips"],
  pick:d=>[...toStart(d),...forms(d["form-trips"],["SENT","PROGRESS"],"f0",always),...tripsOf(d).filter(r=>["DISPATCHED","ASSIGNED","ACCEPTED","EN_ROUTE","IN_TRANSIT","ARRIVING","ON_SITE","PICKED_UP"].includes(upper(r.status))).map(r=>trip(r,["DISPATCHED","ASSIGNED","ACCEPTED"].includes(upper(r.status))?b("Assigned","Affectée"):b("On the road","En route"),"rou",false))]},
 // Only delays and exceptions that are still open: a trip that ended well is no exception, and its page does not list it.
 {id:"history",label:b("Delays and exceptions","Retards et incidents"),icon:TriangleAlert,target:"/workforce/transport/delays-and-exceptions",sources:["form-exceptions"],
  pick:d=>forms(d["form-exceptions"],["OPEN","ALERT"],"f0",always)},
 // Dispatcher menu of drawing 17 also lists fleet checks and trip costs: a reported fault is the dispatcher's to fix (Fault fixed).
 checksArea,costsArea(false),
]};

const WORKLIST:Source={id:"worklist",url:"/api/nutrition/proxy/worklist"};
const SUBSTS:Source={id:"substs",url:"/api/nutrition/proxy/substitutions?page=0&size=100"};
const INCIDENTS:Source={id:"incidents",url:"/api/nutrition/proxy/incidents?page=0&size=100"};
/** An item or reason code in plain words, as the pages of drawing 18 show it. */
const words=(v:unknown)=>{const x=str(v).replace(/_/g," ").toLowerCase();return x.charAt(0).toUpperCase()+x.slice(1);};
const substArea=(role:"diet"|"kitchen"):Area=>({id:"subst",label:b("Meal substitutions","Remplacements de repas"),icon:Replace,target:"/workforce/nutrition/meal-substitutions?role="+role,sources:["substs"],
 pick:d=>d.substs.filter(r=>upper(r.status)==="PROPOSED").map(r=>({key:str(r.id),title:words(r.substitute_item_code)||short(r.id),patientRef:str(r.patient_ref)||undefined,ref:short(r.id),
  state:b("Waiting for approval","En attente d’approbation"),tone:"warn" as Tone,needs:true,at:str(r.created_at)||null}))});
const incidentArea=(role:"diet"|"kitchen"):Area=>({id:"kincident",label:b("Kitchen incidents","Incidents de cuisine"),icon:CircleAlert,target:"/workforce/nutrition/kitchen-incidents?role="+role,sources:["incidents"],
 pick:d=>d.incidents.filter(r=>["OPEN","ESCALATED"].includes(upper(r.status))).map(r=>{const up=upper(r.status)==="ESCALATED";
  return {key:str(r.id),title:str(r.description)||short(r.id),ref:short(r.id),state:up?b("Needs action now","Urgent"):b("Open","Ouvert"),tone:(up?"urg":"warn") as Tone,needs:true,urgent:up,at:str(r.createdAt)||null};})});
const meal=(r:Row,state:Both,tone:Tone,needs:boolean,urgent=false):Item=>({key:str(r.patientRef),title:str(r.patientLabel)||"",patientRef:str(r.patientLabel)?undefined:str(r.patientRef),ref:[str(r.wardCode),str(r.bedCode)].filter(Boolean).join(" "),state,tone,needs,urgent,at:str(r.mealUpdatedAt)||null});
const NUT="/workforce/nutrition/";
/** What a patient of the diet list waits for: a first diet order, a change of the fasting, or a look at the record. */
const dietForm=(r:Row)=>{const who=str(r.patientRef),page=NUT+"patients-and-diets?role=diet";
 return !str(r.orderId)?pressFor(NUT+"diet-orders?role=diet",who):str(r.fastingReason)?pressHref(page,who):page+"&record="+encodeURIComponent(who);};
const nutrition:HomeSpec={id:"M26",dw:18,role:b("Dietitian","Diététicien"),first:b("Patients and diets","Patients et régimes"),sources:[WORKLIST,SUBSTS,INCIDENTS],areas:[
 {id:"patients",listOnly:true,label:b("Patients and diets","Patients et régimes"),icon:Users,target:"M26-S01",sources:["worklist"],
  pick:d=>d.worklist.filter(r=>r.hasException===true||!str(r.orderId)).map(r=>({...(r.hasException===true&&str(r.orderId)?meal(r,b("Needs attention","À vérifier"),"urg",true,true):meal(r,b("No diet order","Pas de régime prescrit"),"warn",true,r.hasException===true)),to:dietForm(r)}))},
 {id:"orders",listOnly:true,label:b("Diet orders","Prescriptions de régime"),icon:Clipboard,target:"M26-S02",sources:["worklist"],
  pick:d=>d.worklist.filter(r=>!!str(r.orderId)&&r.hasException!==true).map(r=>meal(r,str(r.fastingReason)?b("Fasting","À jeun"):b("Ordered","Prescrit"),str(r.fastingReason)?"warn":"ok",false))},
 // Fourth tile of drawing 18 (Meal production): the trays of the worklist that the kitchen has planned or prepared and not yet delivered.
 {id:"production",listOnly:true,label:b("Meal production","Production des repas"),icon:ChefHat,target:"/workforce/nutrition/meal-production?role=diet",sources:["worklist"],
  pick:d=>d.worklist.filter(r=>["PLANNED","PREPARED"].includes(upper(r.mealStatus))).map(r=>meal(r,upper(r.mealStatus)==="PREPARED"?b("Prepared","Préparé"):b("Planned","Planifié"),upper(r.mealStatus)==="PREPARED"?"ok":"info",false))},
 substArea("diet"),incidentArea("diet"),
]};

const SIGNALS:Source={id:"signals",url:"/api/programmes/proxy/sur/signals?status=OPEN&page=0&size=25"};
const APPS:Source={id:"apps",url:"/api/programmes/proxy/uhc/applications?status=SUBMITTED"};
const EXC:Source={id:"exc",url:"/api/programmes/proxy/exceptions?page=0&size=25"};
const prog=(r:Row,state:Both,tone:Tone,urgent=false):Item=>({key:str(r.id)||label(r),title:label(r),ref:short(r.id),state,tone,needs:true,urgent,at:str(r.updatedAt)||str(r.createdAt)||str(r.detectedAt)||null});
/** A signal opens itself, not a form: whether it becomes a case or is dismissed is for the person to choose. */
const PRG="/workforce/programmes/";
/** A programme page names its record in the address itself: /case-signals/<the signal>. */
const progAt=(i:Item,page:string,r:Row):Item=>str(r.id)?{...i,to:pressHref(page+"/"+encodeURIComponent(str(r.id)),null,NEXT)}:i;
/** Each kind of coverage application is kept on its own page. */
const APP_PAGE:Record<string,string>={ENROLMENT:"assisted-enrolment",SUBSIDY:"waiver-support",CONTRIBUTION:"membership-renewal",GRIEVANCE:"complaints-appeals"};
const appAt=(r:Row):Item=>{const i=prog(r,b("Submitted","Soumise"),"rou"),page=APP_PAGE[upper(r.kind)];return page?progAt(i,PRG+"universal-health-coverage/"+page,r):i;};
const programmes:HomeSpec={id:"programmes",dw:19,role:b("Programme lead","Responsable de programme"),first:b("Disease surveillance","Surveillance des maladies"),sources:[SIGNALS,APPS,EXC],areas:[
 {id:"signals",listOnly:true,label:b("Case signals","Signaux de cas"),icon:Globe2,target:"/workforce/programmes/surveillance",sources:["signals"],
  pick:d=>d.signals.map(r=>({...prog(r,b("To review","À examiner"),"warn"),...(str(r.id)?{to:PRG+"surveillance/case-signals/"+encodeURIComponent(str(r.id))}:{})}))},
 {id:"apps",listOnly:true,label:b("Coverage applications","Demandes de couverture"),icon:Inbox,target:"/workforce/programmes/universal-health-coverage",sources:["apps"],
  pick:d=>d.apps.map(r=>appAt(r))},
 {id:"exceptions",listOnly:true,label:b("Exchange errors","Erreurs d’échange"),icon:Eye,target:"/workforce/programmes/exchange/exceptions",sources:["exc"],
  pick:d=>d.exc.map(r=>progAt(prog(r,b("Open","Ouverte"),"urg",true),PRG+"exchange/exchange-errors",r))},
]};

// ---- The other roles of drawings 16 and 17: the same home, built from the registers each role's menu lists (INTEGRATION.md "Roles and menus").
const area=(spec:HomeSpec,id:string):Area=>{const a=spec.areas.find(x=>x.id===id);if(!a)throw new Error("home area "+id);return a;};
const LABS:Source={id:"labs",url:"/api/blood-bank/proxy/lab-results?limit=200"};
const compatArea:Area={id:"compat",label:b("Compatibility and reservation","Compatibilité et réservation"),icon:TestTubeDiagonal,target:"M15-S03",sources:["labs"],
 pick:d=>d.labs.filter(x=>upper(x.status)==="RECORDED").map(x=>({key:str(x.resultId),title:str(x.sampleRef),patientRef:str(x.patientRef),state:b("Waiting for a second person","En attente d’une deuxième personne"),tone:"warn",needs:true,at:str(x.recordedAt)||null} as Item))};
const verifyArea:Area={id:"verify",label:b("Bedside verification","Vérification au lit"),icon:ScanLine,target:"M15-S05",sources:["units"],
 pick:d=>d.units.filter(u=>upper(u.state)==="ISSUED").map(u=>{
  const done=Number((u.reservation as Row|null)?.bedsideChecksPassed)>=2;
  return unit(u,done?b("Checked by two people","Contrôlée par deux personnes"):b("Waiting for a second person","En attente d’une deuxième personne"),done?"ok":"warn",!done);})};
const monitorArea:Area={id:"monitor",label:b("Transfusion monitoring","Surveillance transfusionnelle"),icon:Activity,target:"M15-S06",sources:["units"],
 pick:d=>d.units.filter(u=>upper(u.state)==="ADMINISTERED").map(u=>unit(u,b("In progress","En cours"),"rou",false))};
const bloodLead:HomeSpec={id:"M15-lead",dw:16,role:b("Blood bank lead","Responsable de la banque de sang"),first:b("Blood unit inventory","Stock de sang"),sources:[UNITS,REACTIONS,LABS],
 areas:[area(blood,"inventory"),area(blood,"intake"),compatArea,area(blood,"reactions")]};
const bloodNurse:HomeSpec={id:"M15-nurse",dw:16,role:b("Nurse","Infirmier"),first:b("Blood requests","Demandes de sang"),sources:[REQUESTS,UNITS,REACTIONS],
 areas:[area(blood,"requests"),verifyArea,monitorArea,area(blood,"reactions")]};
/** The director's menu has no intake page: a new intake is counted in their register. */
const directorRegister:Area={...area(mortuary,"register"),pick:d=>[...area(mortuary,"intake").pick(d),...area(mortuary,"register").pick(d)]};
const mortuaryDirector:HomeSpec={id:"M27-director",dw:16,role:b("Hospital director","Directeur"),first:b("Mortuary register","Registre de la morgue"),sources:[CASES,INTAKES,RELEASES,REACTIONS],
 areas:[directorRegister,area(mortuary,"release"),area(blood,"reactions")]};

const AUTHS:Source={id:"auths",url:"/api/insurance/proxy/authorizations?limit=100"};
const CLAIMS:Source={id:"claims",url:"/api/insurance/proxy/claims?limit=100"};
const COVERS:Source={id:"covers",url:"/api/insurance/proxy/coverages?limit=100"};
const PAYERS:Source={id:"payers",url:"/api/insurance/proxy/payers?limit=100"};
const ins=(r:Row,state:Both,tone:Tone,needs:boolean,urgent=false):Item=>({key:str(r.id),title:short(r.id),patientRef:str(r.patient_ref),state,tone,needs,urgent,at:str(r.updated_at)||str(r.created_at)||null});
const F_ELIG=form("insurance","eligibility"),F_TRACK=form("insurance","tracking"),F_CLAIMS=form("insurance","claims"),F_SUBS=form("insurance","submissions"),F_APPEALS=form("insurance","appeals");
const DESK="/workforce/insurance/desk/";
const eligibilityArea:Area={id:"eligibility",label:b("Eligibility","Vérification des droits"),icon:IdCard,target:DESK+"eligibility",sources:["covers","form-eligibility"],
 pick:d=>[...forms(d["form-eligibility"],["NEW"],"f3",always),...d.covers.filter(r=>!["ACTIVE","ELIGIBLE","VERIFIED"].includes(upper(r.status))).map(r=>ins(r,b("New","Nouveau"),"warn",true))]};
const authArea:Area={id:"auth",label:b("Authorisation requests","Demandes de prise en charge"),icon:FileCheck,target:DESK+"authorisation-requests",sources:["auths"],
 pick:d=>d.auths.filter(r=>upper(r.status)==="DRAFT").map(r=>ins(r,b("New","Nouveau"),"warn",true))};
const trackArea:Area={id:"track",label:b("Authorisation tracking","Suivi des accords"),icon:Clock,target:DESK+"authorisation-tracking",sources:["auths","form-tracking"],
 // A request made on the drawn form is followed by its own tracking record, so it is counted once.
 pick:d=>[...forms(d["form-tracking"],["PROGRESS"],"f0",never),...d.auths.filter(r=>str(r.source)!=="REGISTER"&&upper(r.status)==="SUBMITTED").map(r=>ins(r,b("In progress","En cours"),"rou",false))]};
const CLAIM_RULE:Source={id:"claimRule",url:"/api/insurance/proxy/register-settings",quiet:true};
/** A checked claim waits for a second person only while the hospital asks for one (claim_second_person_required). Not read: it waits. */
const checkedClaim=(d:Data)=>d.claimRule?.some(r=>r.key==="claim_second_person_required"&&r.value===false)?b("Checked, to send","Vérifiée, à envoyer"):b("Waiting for a second person","En attente d’une deuxième personne");
const claimArea:Area={id:"claims",label:b("Claim preparation","Préparation des factures assurance"),icon:Receipt,target:DESK+"claim-preparation",sources:["claims","form-claims"],
 pick:d=>[...forms(d["form-claims"],["NEW","PENDING"],"f1",always).map(i=>i.state===FORM_STATE.PENDING[0]?{...i,state:checkedClaim(d)}:i),...d.claims.filter(r=>["DRAFT","VALIDATED"].includes(upper(r.status))).map(r=>ins(r,upper(r.status)==="DRAFT"?b("New","Nouveau"):checkedClaim(d),"warn",true))]};
const appealArea:Area={id:"appeals",label:b("Appeals and settlement","Recours et règlement"),icon:Gavel,target:DESK+"appeals-and-settlement",sources:["claims","form-appeals"],
 // An answered claim (ADJUDICATED) the payer approved for less than its total is the one to appeal.
 pick:d=>[...forms(d["form-appeals"],["NEW","SENT","PENDING"],"f0",s=>s!=="SENT"),...d.claims.filter(r=>upper(r.status)==="ADJUDICATED"&&Number(r.approved_minor)<Number(r.total_minor)).map(r=>ins(r,b("New","Nouveau"),"urg",true,true))]};
/** Payers and plans: the drawing's first insurance page (menu: payers eligibility preauth tracking claims submissions appeals); a count, nothing to do. */
const payersArea:Area={id:"payers",label:b("Payers and plans","Assureurs et régimes"),icon:Landmark,target:DESK+"payers-and-plans",sources:["payers"],
 pick:d=>d.payers.map(r=>{const on=["ACTIVE","IN_USE"].includes(upper(r.status))||r.active===true;
  return {key:str(r.id),title:str(r.name)||str(r.code)||short(r.id),state:on?b("Active","Actif"):b("Off","Désactivé"),tone:(on?"ok":"off") as Tone,needs:false,at:null};})};
const submissionArea:Area={id:"submissions",label:b("Submission and answers","Envois et réponses"),icon:Send,target:DESK+"submission-and-answers",sources:["claims","form-claims","form-submissions"],
 // A claim approved for sending waits here until its submission is recorded.
 pick:d=>[...toFollow(d["form-claims"],"OK",d["form-submissions"],"f1",b("To send","À envoyer")),...forms(d["form-submissions"],["SENT","ALERT"],"f0",s=>s==="ALERT"),...d.claims.filter(r=>upper(r.status)==="SUBMITTED").map(r=>ins(r,b("Waiting for the insurer","En attente de l’assureur"),"rou",false))]};
const insurance:HomeSpec={id:"M20",dw:17,role:b("Insurance officer","Agent d’assurance"),first:b("Payers and plans","Assureurs et régimes"),sources:[PAYERS,COVERS,AUTHS,CLAIMS,CLAIM_RULE,F_ELIG,F_TRACK,F_CLAIMS,F_SUBS,F_APPEALS],
 areas:[payersArea,eligibilityArea,authArea,trackArea,claimArea,submissionArea,appealArea]};
/** Payers switched off wait for the director's Reactivate (second person, drawing 17). */
const payersOffArea:Area={id:"payers",label:b("Payers and plans","Assureurs et régimes"),icon:Landmark,target:DESK+"payers-and-plans",sources:["payers"],
 pick:d=>d.payers.filter(r=>!(["ACTIVE","IN_USE"].includes(upper(r.status))||r.active===true)).map(r=>({key:str(r.id),title:str(r.name)||str(r.code)||short(r.id),ref:short(r.id),
  state:b("Off","Désactivé"),tone:"off" as Tone,needs:true,at:str(r.updated_at)||null}))};
// Director menu of drawing 17: tripcost payers claims appeals; the trip cost approval is the director's step.
const insuranceDirector:HomeSpec={id:"M20-director",dw:17,role:b("Hospital director","Directeur"),first:b("Trip costs","Coûts des trajets"),sources:[COSTS,PAYERS,CLAIMS,CLAIM_RULE,F_CLAIMS,F_APPEALS],areas:[costsArea(true),payersOffArea,claimArea,appealArea]};
const referralsDoctor:HomeSpec={id:"M16-doctor",dw:17,role:b("Doctor","Médecin"),first:b("Authorisation requests","Demandes de prise en charge"),sources:[REFERRALS,AUTHS,RECEIVED,F_RPREP,F_RACCEPT,F_RFOLLOW],
 areas:[authArea,area(referrals,"toSend"),area(referrals,"worklist"),area(referrals,"waiting"),area(referrals,"followup")]};
const transportCrew:HomeSpec={id:"M25-crew",dw:17,role:b("Ambulance crew","Équipage"),first:b("Dispatch board","Tableau de régulation"),sources:[TRANSPORT,F_ASSIGN,F_TRIPS,F_EXC,CHECKS,COSTS],
 // Crew menu of drawing 17: board trips exceptions checks tripcost. The first place is the crew's own step: an ambulance leaves only after "Equipment checked".
 areas:[{id:"assign",label:b("Dispatch assignment","Affectation"),icon:Route,target:"/workforce/transport/dispatch-assignment",sources:["form-assign"],pick:d=>forms(d["form-assign"],["NEW"],"f1",always)},area(transport,"active"),area(transport,"history"),checksArea,costsArea(false)]};

// Roles of drawings 18 and 19 whose job differs from their area's default home: the kitchen lead (not the dietitian), the coverage officer and the finance officer (not the programme lead).
const kitchen:HomeSpec={id:"M26-kitchen",dw:18,role:b("Kitchen lead","Chef de cuisine"),first:b("Meal production","Production des repas"),sources:[WORKLIST,SUBSTS,INCIDENTS],areas:[
 {id:"production",listOnly:true,label:b("Meal production","Production des repas"),icon:ChefHat,target:"/workforce/nutrition/meal-production?role=kitchen",sources:["worklist"],
  pick:d=>d.worklist.filter(r=>!!str(r.orderId)&&r.hasException!==true).map(r=>meal(r,str(r.fastingReason)?b("Fasting","\u00C0 jeun"):b("Ordered","Prescrit"),str(r.fastingReason)?"warn":"ok",false))},
 // Drawing 18 kitchen lead menu: production delivery subst kincident.
 {id:"delivery",listOnly:true,label:b("Meal delivery","Distribution"),icon:Utensils,target:"/workforce/nutrition/meal-delivery?role=kitchen",sources:["worklist"],
  pick:d=>d.worklist.filter(r=>!!str(r.orderId)&&!str(r.fastingReason)).map(r=>({...meal(r,b("To deliver","\u00C0 distribuer"),"info",r.hasException===true,r.hasException===true),to:pressFor(NUT+"meal-delivery?role=kitchen",str(r.patientRef))}))},
 substArea("kitchen"),incidentArea("kitchen"),
]};
const coverage:HomeSpec={id:"programmes-uhc",dw:19,role:b("Coverage officer","Agent de couverture"),first:b("Coverage dashboard","Tableau de couverture"),sources:[APPS],areas:[
 {id:"apps",listOnly:true,label:b("Coverage applications","Demandes de couverture"),icon:Inbox,target:"/workforce/programmes/universal-health-coverage/coverage-dashboard",sources:["apps"],
  pick:d=>d.apps.map(r=>appAt(r))},
]};
const financing:HomeSpec={id:"programmes-financing",dw:19,role:b("Finance officer","Agent des finances"),first:b("Charges, invoices and claims","Charges, factures et demandes"),sources:[CLAIMS,CLAIM_RULE],areas:[
 {id:"claims",listOnly:true,label:b("Charges, invoices and claims","Charges, factures et demandes"),icon:FolderCheck,target:"/workforce/programmes/health-financing/charges-claims",sources:["claims"],
  pick:d=>d.claims.filter(r=>["DRAFT","VALIDATED"].includes(upper(r.status))).map(r=>ins(r,upper(r.status)==="DRAFT"?b("New","Nouveau"):checkedClaim(d),"warn",true)).map(i=>({...i,to:pressHref(PRG+"health-financing/charges-claims/"+encodeURIComponent(i.key),null,NEXT)}))},
]};

const SPECS:Record<string,HomeSpec>={"M26-kitchen":kitchen,"programmes-uhc":coverage,"programmes-financing":financing,M15:blood,M27:mortuary,M16:referrals,M25:transport,M26:nutrition,programmes,
 "M15-lead":bloodLead,"M15-nurse":bloodNurse,"M27-director":mortuaryDirector,M20:insurance,"M20-director":insuranceDirector,"M16-doctor":referralsDoctor,"M25-crew":transportCrew};
export const supportHomeFor=(workArea?:string|null):HomeSpec|null=>workArea&&Object.hasOwn(SPECS,workArea)?SPECS[workArea]:null;
export const SUPPORT_HOME_AREAS=Object.keys(SPECS);
