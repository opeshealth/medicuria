// G-S04 role home: assigned work and urgent exceptions read from existing authorised BFF list routes.
// Visibility only follows the server-derived module status (or, for programmes, a successful read); each read
// is re-authorised by its service. No hospital value is hardcoded: every figure comes from the response.

/** module: catalog id gating the card ("probe" cards show only after an authorised read). urgent: an alert when non-zero. */
export const DASHBOARD_CARDS=Object.freeze([
 {id:"lab-critical",module:"M11",api:"/api/lab/proxy/critical/open",list:"notifications",urgent:true,target:"M11-S01",en:"Critical results awaiting acknowledgement",fr:"Résultats critiques à acquitter"},
 {id:"duty-alerts",module:"M37",api:"/api/operations/proxy/connectors/M37/inbox",urgent:true,target:"M37-S01",en:"My on-duty alerts",fr:"Mes alertes de garde"},
 {id:"notes-to-sign",module:"M05",api:"/api/clinical/notes/awaiting-signature?page=0&size=25",target:"M05-S01",en:"Notes awaiting my signature",fr:"Notes en attente de ma signature"},
 {id:"doses-due",module:"M09",api:"/api/dose-administration/proxy/worklist?page=0&size=25",urgent:true,target:"M09-S01",en:"Doses due or overdue",fr:"Doses dues ou en retard"},
 {id:"lab-worklist",module:"M11",api:"/api/lab/proxy/worklist",list:"specimens",target:"M11-S01",en:"Laboratory worklist",fr:"Liste de travail du laboratoire"},
 {id:"nursing-my-tasks",module:"M10",api:"/api/nursing/proxy/my-tasks",list:"tasks",target:"M10-S01",en:"My nursing tasks",fr:"Mes tâches infirmières"},
 {id:"nursing-verify",module:"M10",api:"/api/nursing/proxy/tasks-to-verify",list:"tasks",target:"M10-S01",en:"Tasks waiting for verification",fr:"Tâches à vérifier"},
 {id:"nursing-handovers",module:"M10",api:"/api/nursing/proxy/my-handovers",list:"handovers",target:"M10-S01",en:"Handovers to acknowledge",fr:"Transmissions à acquitter"},
 {id:"theatre-today",module:"M14",api:"/api/operations/proxy/M14/cases",today:true,target:"M14-S01",en:"Theatre cases today",fr:"Interventions du jour"},
 {id:"blood-available",module:"M15",api:"/api/blood-bank/proxy/units?state=AVAILABLE",target:"M15-S01",en:"Blood units available",fr:"Unités de sang disponibles"},
 {id:"blood-quarantined",module:"M15",api:"/api/blood-bank/proxy/units?state=QUARANTINED",target:"M15-S01",en:"Blood units in quarantine",fr:"Unités de sang en quarantaine"},
 {id:"pharmacy-queue",module:"M13",api:"/api/pharmacy/proxy/queue",target:"M13-S01",en:"Prescriptions to dispense",fr:"Prescriptions à dispenser"},
 {id:"imaging-requests",module:"M12",api:"/api/imaging/proxy/worklists/requests",target:"M12-S01",en:"Imaging requests",fr:"Demandes d’imagerie"},
 {id:"imaging-verification",module:"M12",api:"/api/imaging/proxy/worklists/verification",target:"M12-S01",en:"Reports waiting for verification",fr:"Comptes rendus à valider"},
 {id:"registry-provisional",module:"M01",api:"/api/registry/proxy/provisional-worklist",target:"M01-S01",en:"Provisional identities to resolve",fr:"Identités provisoires à régulariser"},
 {id:"appointments",module:"M02",api:"/api/scheduling/proxy/appointments/page",today:true,zone:"/api/scheduling/proxy/facility/settings",target:"M02-S01",en:"Today's appointments",fr:"Rendez-vous du jour"},
 {id:"waitlist",module:"M02",api:"/api/scheduling/proxy/waitlist/page",target:"M02-S01",en:"Waiting list",fr:"Liste d’attente"},
 {id:"ward-occupancy",module:"M04",api:"/api/beds/proxy/occupancy",list:"wards",target:"M04-S01",en:"Wards with occupancy",fr:"Services et occupation"},
 {id:"billing-invoices",module:"M19",api:"/api/billing-and-cashier/proxy/invoices",target:"M19-S01",en:"Invoices",fr:"Factures"},
 {id:"billing-disputes",module:"M19",api:"/api/billing-and-cashier/proxy/disputes",urgent:true,target:"M19-S01",en:"Invoice disputes to resolve",fr:"Contestations de facture à traiter"},
 {id:"billing-refunds",module:"M19",api:"/api/billing-and-cashier/proxy/refunds",target:"M19-S01",en:"Refunds waiting for a decision",fr:"Remboursements en attente de décision"},
 {id:"insurance-claims",module:"M20",api:"/api/insurance/proxy/claims",target:"M20-S01",en:"Insurance claims",fr:"Demandes de remboursement"},
 {id:"insurance-authorizations",module:"M20",api:"/api/insurance/proxy/authorizations",target:"M20-S01",en:"Prior authorisations",fr:"Accords préalables"},
 {id:"hr-leave",module:"M24",api:"/api/hr/proxy/leave-requests",target:"M24-S01",en:"Leave requests",fr:"Demandes de congé"},
 {id:"hr-changes",module:"M24",api:"/api/hr/proxy/changes",target:"M24-S01",en:"Staff record changes to approve",fr:"Modifications de dossier à approuver"},
 {id:"hr-bank",feature:"M24.pay",module:"M24",api:"/api/hr/proxy/payment-account-changes",urgent:true,target:"M24-S01",en:"Payment account changes to approve",fr:"Changements de compte de paiement à approuver"},
 {id:"hr-overlaps",feature:"M24.attendance",module:"M24",api:"/api/hr/proxy/attendance/overlaps",target:"M24-S01",en:"Attendance overlaps",fr:"Chevauchements de présence"},
 {id:"procurement",module:"M21",api:"/api/operations/proxy/M21/items",target:"M21-S01",en:"Procurement records",fr:"Dossiers d’achat"},
 {id:"stores",module:"M22",api:"/api/operations/proxy/M22/items",target:"M22-S01",en:"Stock items",fr:"Articles en stock"},
 {id:"inspections",module:"M23",api:"/api/operations/proxy/M23/maintenance/inspections/pending",urgent:true,target:"M23-S01",en:"Inspections due",fr:"Inspections à réaliser"},
 {id:"assets",module:"M23",api:"/api/operations/proxy/M23/items",target:"M23-S01",en:"Assets and work orders",fr:"Équipements et interventions"},
 {id:"transport",module:"M25",api:"/api/operations/proxy/M25/items",target:"M25-S01",en:"Transport requests",fr:"Demandes de transport"},
 {id:"nutrition-worklist",module:"M26",api:"/api/nutrition/proxy/worklist",target:"M26-S01",en:"Diet orders to prepare",fr:"Régimes à préparer"},
 {id:"mortuary-cases",module:"M27",api:"/api/operations/proxy/M27/cases",target:"M27-S01",en:"Mortuary cases",fr:"Dossiers de la morgue"},
 {id:"org-changes",module:"M29",api:"/api/operations/proxy/M29/items",target:"M29-S01",en:"Facility structure and settings changes",fr:"Modifications de la structure et des paramètres"},
 {id:"notifications",module:"M37",api:"/api/operations/proxy/connectors/M37/queue",target:"M37-S01",en:"Notifications to deliver",fr:"Notifications à transmettre"},
 {id:"audit-exports",feature:"M34.exports",module:"M34",api:"/api/audit/proxy/exports",target:"M34-S01",en:"Audit exports to review",fr:"Exports d’audit à examiner"},
 {id:"audit-retention",feature:"M34.retention",module:"M34",api:"/api/audit/proxy/retention/reviews",target:"M34-S01",en:"Retention reviews",fr:"Revues de conservation"},
 {id:"reliability-incidents",module:"M40",api:"/api/reliability/proxy/incidents",urgent:true,target:"M40-S01",en:"Service incidents",fr:"Incidents de service"},
 {id:"reliability-alarms",module:"M40",api:"/api/reliability/proxy/posture-alarms",urgent:true,target:"M40-S01",en:"Backup posture alarms",fr:"Alarmes de sauvegarde"},
 {id:"programmes-inbox",module:"probe",api:"/api/programmes/proxy/inbox?page=0&size=25",target:"/workforce/programmes/exchange/inbox",en:"Programme feedback inbox",fr:"Retours des programmes"},
 {id:"programmes-coverage",module:"probe",api:"/api/programmes/proxy/uhc/applications?status=SUBMITTED",target:"/workforce/programmes/universal-health-coverage",en:"Coverage applications to review",fr:"Demandes de couverture à examiner"},
 {id:"programmes-surveillance",module:"probe",api:"/api/programmes/proxy/sur/signals?status=OPEN&page=0&size=25",target:"/workforce/programmes/surveillance",en:"Disease signals to review",fr:"Signaux de maladie à examiner"},
 {id:"programmes-remittances",module:"probe",api:"/api/programmes/proxy/fin/remittances",list:"items",target:"/workforce/programmes/health-financing",en:"Programme remittances",fr:"Versements des programmes"},
 {id:"programmes-exceptions",module:"probe",api:"/api/programmes/proxy/exceptions?page=0&size=25",urgent:true,target:"/workforce/programmes/exchange/exceptions",en:"Programme exchange exceptions",fr:"Exceptions d’échange des programmes"},
]);
export const MAX_CARDS=8;
/** Wall clock of a time zone at one instant, as a UTC-based Date. */
function clockIn(zone,at){
 const part={};
 for(const p of new Intl.DateTimeFormat("en-GB",{timeZone:zone,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).formatToParts(at))part[p.type]=Number(p.value);
 return Date.UTC(part.year,part.month-1,part.day,part.hour,part.minute,part.second);
}
/** The instant of local midnight y-m-d in a zone (DST-safe: the offset is re-read at the candidate). */
function midnightIn(zone,y,m,d){
 const wall=Date.UTC(y,m,d);let t=wall;
 for(let i=0;i<3;i++)t=wall-(clockIn(zone,new Date(t))-t);
 return new Date(t);
}
/** [start,end) of the calendar day containing now, in the facility zone. Null when the zone is unknown to this browser. */
export function dayIn(zone,now=new Date()){
 try{
  const c=new Date(clockIn(zone,now));
  return {start:midnightIn(zone,c.getUTCFullYear(),c.getUTCMonth(),c.getUTCDate()),end:midnightIn(zone,c.getUTCFullYear(),c.getUTCMonth(),c.getUTCDate()+1)};
 }catch{return null;}
}
const iso=d=>d.toISOString().replace(/\.\d{3}Z$/,"Z");
/**
 * The card's request URL. "today" cards ask the service for the calendar day (ISO instants, as the route allows).
 * A card with a zone route counts the facility day (M02-S05 time zone): without that zone it has no URL (null), never the browser's day.
 */
export function cardUrl(card,now=new Date(),zone){
 if(!card.today)return card.api;
 let start,end;
 if(card.zone){
  const day=zone?dayIn(zone,now):null;
  if(!day)return null;
  ({start,end}=day);
 }else{start=new Date(now.getFullYear(),now.getMonth(),now.getDate());end=new Date(start.getTime()+86400000);}
 return card.api+"?from="+encodeURIComponent(iso(start))+"&to="+encodeURIComponent(iso(end));
}
/** The facility time zone from the owner's settings answer ({configured,timeZone}); null when it is not set. */
export function zoneOf(body){
 return body&&body.configured===true&&typeof body.timeZone==="string"&&body.timeZone?body.timeZone:null;
}

const CLINICAL_AREAS=new Set(["M01","M02","M03","M04","M05","M06","M07","M08","M09","M10","M11","M12","M13","M14","M15","M16","M17"]);
const FINANCE=new Set(["M19","M20"]);
const navigable=status=>status==="available"||status==="check";
/** A part with its own permission is left out when the session does not hold it. */
const permitted=(statuses,feature)=>!feature||statuses?.[feature]!=="role";
/** Cards whose module the server lets this session open, the role's own work area first, urgent cards before the rest. */
export function selectCards(statuses,workArea){
 // Clinical homes never start with finance cards (UIUX v1.1 workforce shell); billing and claims stay on their own homes.
 const clinicalHome=CLINICAL_AREAS.has(workArea);
 const eligible=DASHBOARD_CARDS.filter(card=>(card.module==="probe"?!clinicalHome:navigable(statuses?.[card.module]))&&!(clinicalHome&&FINANCE.has(card.module))&&permitted(statuses,card.feature));
 // Programme cards belong to the programmes area; elsewhere they follow the role's own modules.
 const mine=card=>card.module===workArea||(card.module==="probe"&&workArea==="programmes");
 const rank=card=>(mine(card)?0:2)+(card.urgent?0:1)+(card.module==="probe"&&!mine(card)?4:0);
 return eligible.map((card,index)=>({card,index})).sort((a,b)=>rank(a.card)-rank(b.card)||a.index-b.index).slice(0,MAX_CARDS).map(x=>x.card);
}

const LIST_KEYS=["items","rows","content","results","data","entries","tasks","cases","incidents","alarms","claims","invoices","requests"];
/** Count of the first page; never a patient detail. null when the body is not a recognisable list (shown as unavailable). */
export function countOf(body,listKey){
 if(Array.isArray(body))return {count:body.length,more:false};
 if(!body||typeof body!=="object")return null;
 const key=listKey&&Array.isArray(body[listKey])?listKey:LIST_KEYS.find(k=>Array.isArray(body[k]));
 if(!key)return null;
 const total=[body.total,body.totalElements,body.totalCount].find(v=>Number.isSafeInteger(v)&&v>=0);
 // A total from a capped scan (truncated) is a lower bound, never an exact count.
 if(total!==undefined)return {count:total,more:body.truncated===true};
 const more=!!(body.nextCursor||body.nextAfter||body.next||body.hasMore||body.after||(body.page&&body.page.hasNext));
 return {count:body[key].length,more};
}

/** ready | empty | denied | login | unavailable. Only a successful, recognisable read may say "nothing waiting". */
export function cardPhase(status,body,listKey){
 if(status===401)return {phase:"login"};
 if(status===403||status===404)return {phase:"denied"};
 if(status<200||status>=300)return {phase:"unavailable"};
 const counted=countOf(body,listKey);
 if(!counted)return {phase:"unavailable"};
 return counted.count===0&&!counted.more?{phase:"empty",count:0}:{phase:"ready",...counted};
}

/**
 * Role quick actions of the generic "My work" home (UIUX v2.4 role_profiles: R21–R61 quick actions), keyed by work area.
 * target: a catalogue screen id (shown when the server lets the session open its module) or a programme page path
 * (shown only after the named probe card read succeeded). Destinations re-authorise every request.
 */
const A=(target,en,fr,probe,feature)=>Object.freeze({target,en,fr,...(probe?{probe}:{}),...(feature?{feature}:{})});
export const ROLE_ACTIONS=Object.freeze({
 M21:[A("M21-S02","New requisition","Nouvelle demande"),A("M21-S03","Review approvals","Examiner les approbations",null,"M21.approve"),A("M21-S04","Open purchase orders","Ouvrir les bons de commande",null,"M21.order"),A("M21-S05","Match goods receipts","Rapprocher les réceptions",null,"M21.match")],
 M22:[A("M22-S02","Receive goods","Réceptionner les biens"),A("M22-S03","Issue stock","Sortir le stock"),A("M22-S05","Count stock","Compter le stock"),A("M22-S01","Stores inventory","Inventaire du magasin")],
 M23:[A("M23-S03","Open a fault","Ouvrir une panne"),A("M23-S04","Record maintenance","Enregistrer la maintenance"),A("M23-S05","Review return to service","Examiner la remise en service",null,"M23.return"),A("M23-S01","Asset register","Registre des équipements")],
 M25:[A("M25-S04","Open assigned trip","Ouvrir le trajet affecté"),A("M25-S03","Review readiness","Examiner la disponibilité"),A("M25-S05","Trip history and exceptions","Historique et exceptions des trajets")],
 M26:[A("M26-S01","Review diet orders","Examiner les régimes"),A("M26-S02","Submit a diet order","Soumettre un régime",null,"M26.prescribe"),A("M26-S03","Meal production plan","Plan de production des repas"),A("M26-S04","Meal delivery","Livraison des repas",null,"M26.delivery")],
 M27:[A("M27-S02","Record intake","Enregistrer l’admission",null,"M27.intake"),A("M27-S03","Record transfer","Enregistrer le transfert"),A("M27-S04","Review release","Examiner la remise",null,"M27.review"),A("M27-S01","Mortuary register","Registre de la morgue")],
 M28:[A("M28-S24","Prepare monthly report","Préparer le rapport mensuel"),A("M28-S22","Export department report","Exporter le rapport d’un service"),A("M28-S23","Review missing data","Vérifier les données manquantes"),A("M28-S25","Open report archive","Ouvrir les archives des rapports"),A("M28-S01","Hospital operations dashboard","Tableau de bord des opérations"),A("M28-S02","Clinical service analytics","Analyses cliniques"),A("M28-S03","Financial analytics","Analyses financières"),A("M28-S04","Report catalogue & execution","Catalogue et exécution des rapports")],
 M29:[A("M29-S04","Review proposed changes","Examiner les modifications"),A("M29-S01","Open facility configuration","Ouvrir la configuration"),A("M29-S03","Open service catalogue","Ouvrir le catalogue des services")],
 M34:[A("M34-S01","Search evidence","Rechercher des preuves"),A("M34-S02","Open an event","Ouvrir un événement"),A("M34-S04","Review exports","Examiner les exports",null,"M34.exports"),A("M34-S05","Retention holds","Conservation et gel",null,"M34.holds")],
 M37:[A("M37-S01","Notification inbox","Boîte de notifications"),A("M37-S02","Detail & acknowledgement","Détail et accusé de réception"),A("M37-S04","Delivery failures & escalation","Échecs et escalade"),A("M37-S03","Templates & routing","Modèles et routage")],
 M40:[A("M40-S02","Investigate incidents","Examiner les incidents"),A("M40-S03","Review backups","Examiner les sauvegardes"),A("M40-S01","Service health","Santé des services"),A("M39-S04","Open release plan","Ouvrir le plan de version")],
 programmes:[
  A("/workforce/programmes/universal-health-coverage/eligibility","Service-date coverage check","Vérification de la couverture à la date du service","programmes-coverage"),
  A("/workforce/programmes/universal-health-coverage/preauthorization","Pre-authorisation and entitlement reservation","Accord préalable et réservation de droits","programmes-coverage"),
  A("/workforce/programmes/universal-health-coverage/enrolment","Assisted enrolment and evidence","Adhésion assistée et pièces","programmes-coverage"),
  A("/workforce/programmes/health-financing/remittance","Remittance matching and payment allocation","Rapprochement des remises et affectation des paiements","programmes-remittances"),
  A("/workforce/programmes/health-financing/receivables","Payer receivables and ageing","Créances des payeurs et ancienneté","programmes-remittances"),
  A("/workforce/programmes/health-financing/report","Facility financing and expenditure reporting","Rapport de financement et de dépenses de l'établissement","programmes-remittances"),
  A("/workforce/programmes/surveillance/signals","Review case signals","Examiner les signaux de cas","programmes-surveillance"),
  A("/workforce/programmes/surveillance/notification","Notify classified cases","Notifier les cas classés","programmes-surveillance"),
  A("/workforce/programmes/surveillance/zero-report","Routine and zero reports","Rapports courants et rapports zéro","programmes-surveillance"),
  A("/workforce/programmes/exchange/exceptions","Exchange errors","Erreurs d'échange","programmes-exceptions"),
 ],
});
/** The role's quick actions this session may open: module status for screens, a successful probe read for programme pages. */
export function roleActions(statuses,workArea,loaded){
 const list=workArea&&Object.hasOwn(ROLE_ACTIONS,workArea)?ROLE_ACTIONS[workArea]:[];
 return list.filter(action=>action.probe?["ready","empty"].includes(loaded?.[action.probe]?.phase??""):navigable(statuses?.[action.target.split("-")[0]])&&permitted(statuses,action.feature));
}

export const DASHBOARD_TEXT=Object.freeze({
 en:{title:"Your work today",alerts:"Needs attention now",service:"{n} of your work lists could not be read. Their counts are not shown.",refresh:"Refresh",open:"Open",loading:"Loading…",empty:"Nothing waiting.",denied:"Your role cannot view this list.",login:"Sign in again to see this list.",unavailable:"Unavailable. This list could not be read, so this does not mean there is nothing waiting.",more:"more than",alert:"Needs attention",calm:"Nothing needs your attention right now.",none:"No work lists are available for your role yet. Use the tasks below.",firstPage:"First page of results",listsCalm:"Nothing is waiting in your work lists.",actions:"Quick actions"},
 fr:{title:"Votre travail du jour",alerts:"À traiter maintenant",service:"{n} de vos listes de travail n’ont pas pu être lues. Leurs nombres ne sont pas affichés.",refresh:"Actualiser",open:"Ouvrir",loading:"Chargement…",empty:"Rien en attente.",denied:"Votre rôle ne permet pas de consulter cette liste.",login:"Reconnectez-vous pour voir cette liste.",unavailable:"Indisponible. Cette liste n’a pas pu être lue ; cela ne signifie pas qu’il n’y a rien en attente.",more:"plus de",alert:"À traiter",calm:"Rien à traiter en urgence pour le moment.",none:"Aucune liste de travail n’est disponible pour votre rôle. Utilisez les tâches ci-dessous.",firstPage:"Première page de résultats",listsCalm:"Rien n’attend dans vos listes de travail.",actions:"Actions rapides"},
});
