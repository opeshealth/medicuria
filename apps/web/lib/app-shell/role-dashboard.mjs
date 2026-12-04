// G-S04 role home: assigned work and urgent exceptions read from existing authorised BFF list routes.
// Visibility only follows the server-derived module status (or, for programmes, a successful read); each read
// is re-authorised by its service. No hospital value is hardcoded: every figure comes from the response.

/** module: catalog id gating the card ("probe" cards show only after an authorised read). urgent: an alert when non-zero. */
export const DASHBOARD_CARDS=Object.freeze([
 {id:"lab-critical",module:"M11",api:"/api/lab/proxy/critical/open",urgent:true,target:"M11-S01",en:"Critical results awaiting acknowledgement",fr:"Résultats critiques à acquitter"},
 {id:"lab-worklist",module:"M11",api:"/api/lab/proxy/worklist",target:"M11-S01",en:"Laboratory worklist",fr:"Liste de travail du laboratoire"},
 {id:"nursing-my-tasks",module:"M10",api:"/api/nursing/proxy/my-tasks",target:"M10-S01",en:"My nursing tasks",fr:"Mes tâches infirmières"},
 {id:"nursing-verify",module:"M10",api:"/api/nursing/proxy/tasks-to-verify",target:"M10-S01",en:"Tasks waiting for verification",fr:"Tâches à vérifier"},
 {id:"nursing-handovers",module:"M10",api:"/api/nursing/proxy/my-handovers",target:"M10-S01",en:"Handovers to acknowledge",fr:"Transmissions à acquitter"},
 {id:"pharmacy-queue",module:"M13",api:"/api/pharmacy/proxy/queue",target:"M13-S01",en:"Prescriptions to dispense",fr:"Prescriptions à dispenser"},
 {id:"imaging-requests",module:"M12",api:"/api/imaging/proxy/worklists/requests",target:"M12-S01",en:"Imaging requests",fr:"Demandes d’imagerie"},
 {id:"imaging-verification",module:"M12",api:"/api/imaging/proxy/worklists/verification",target:"M12-S01",en:"Reports waiting for verification",fr:"Comptes rendus à valider"},
 {id:"registry-provisional",module:"M01",api:"/api/registry/proxy/provisional-worklist",target:"M01-S01",en:"Provisional identities to resolve",fr:"Identités provisoires à régulariser"},
 {id:"appointments",module:"M02",api:"/api/scheduling/proxy/appointments/page",target:"M02-S01",en:"Appointments",fr:"Rendez-vous"},
 {id:"waitlist",module:"M02",api:"/api/scheduling/proxy/waitlist/page",target:"M02-S01",en:"Waiting list",fr:"Liste d’attente"},
 {id:"ward-occupancy",module:"M04",api:"/api/beds/proxy/occupancy",list:"wards",target:"M04-S01",en:"Wards with occupancy",fr:"Services et occupation"},
 {id:"billing-invoices",module:"M19",api:"/api/m19/proxy/invoices",target:"M19-S01",en:"Invoices",fr:"Factures"},
 {id:"billing-disputes",module:"M19",api:"/api/m19/proxy/disputes",urgent:true,target:"M19-S01",en:"Invoice disputes to resolve",fr:"Contestations de facture à traiter"},
 {id:"billing-refunds",module:"M19",api:"/api/m19/proxy/refunds",target:"M19-S01",en:"Refunds waiting for a decision",fr:"Remboursements en attente de décision"},
 {id:"insurance-claims",module:"M20",api:"/api/insurance/proxy/claims",target:"M20-S01",en:"Insurance claims",fr:"Demandes de remboursement"},
 {id:"insurance-authorizations",module:"M20",api:"/api/insurance/proxy/authorizations",target:"M20-S01",en:"Prior authorisations",fr:"Accords préalables"},
 {id:"hr-leave",module:"M24",api:"/api/hr/proxy/leave-requests",target:"M24-S01",en:"Leave requests",fr:"Demandes de congé"},
 {id:"hr-changes",module:"M24",api:"/api/hr/proxy/changes",target:"M24-S01",en:"Staff record changes to approve",fr:"Modifications de dossier à approuver"},
 {id:"hr-bank",module:"M24",api:"/api/hr/proxy/payment-account-changes",urgent:true,target:"M24-S01",en:"Payment account changes to approve",fr:"Changements de compte de paiement à approuver"},
 {id:"hr-overlaps",module:"M24",api:"/api/hr/proxy/attendance/overlaps",target:"M24-S01",en:"Attendance overlaps",fr:"Chevauchements de présence"},
 {id:"procurement",module:"M21",api:"/api/operations/proxy/M21/items",target:"M21-S01",en:"Procurement records",fr:"Dossiers d’achat"},
 {id:"stores",module:"M22",api:"/api/operations/proxy/M22/items",target:"M22-S01",en:"Stock items",fr:"Articles en stock"},
 {id:"inspections",module:"M23",api:"/api/operations/proxy/M23/maintenance/inspections/pending",urgent:true,target:"M23-S01",en:"Inspections due",fr:"Inspections à réaliser"},
 {id:"assets",module:"M23",api:"/api/operations/proxy/M23/items",target:"M23-S01",en:"Assets and work orders",fr:"Équipements et interventions"},
 {id:"transport",module:"M25",api:"/api/operations/proxy/M25/items",target:"M25-S01",en:"Transport requests",fr:"Demandes de transport"},
 {id:"nutrition-worklist",module:"M26",api:"/api/nutrition/proxy/worklist",target:"M26-S01",en:"Diet orders to prepare",fr:"Régimes à préparer"},
 {id:"mortuary-cases",module:"M27",api:"/api/operations/proxy/M27/cases",target:"M27-S01",en:"Mortuary cases",fr:"Dossiers de la morgue"},
 {id:"notifications",module:"M37",api:"/api/operations/proxy/connectors/M37/queue",target:"M37-S01",en:"Notifications to deliver",fr:"Notifications à transmettre"},
 {id:"audit-exports",module:"M34",api:"/api/audit/proxy/exports",target:"M34-S01",en:"Audit exports to review",fr:"Exports d’audit à examiner"},
 {id:"audit-retention",module:"M34",api:"/api/audit/proxy/retention/reviews",target:"M34-S01",en:"Retention reviews",fr:"Revues de conservation"},
 {id:"reliability-incidents",module:"M40",api:"/api/reliability/proxy/incidents",urgent:true,target:"M40-S01",en:"Service incidents",fr:"Incidents de service"},
 {id:"reliability-alarms",module:"M40",api:"/api/reliability/proxy/posture-alarms",urgent:true,target:"M40-S01",en:"Backup posture alarms",fr:"Alarmes de sauvegarde"},
 {id:"programmes-inbox",module:"probe",api:"/api/programmes/proxy/inbox?page=0&size=25",target:"/workforce/programmes",en:"Programme feedback inbox",fr:"Retours des programmes"},
 {id:"programmes-exceptions",module:"probe",api:"/api/programmes/proxy/exceptions?page=0&size=25",urgent:true,target:"/workforce/programmes/exchange",en:"Programme exchange exceptions",fr:"Exceptions d’échange des programmes"},
]);
export const MAX_CARDS=8;

const navigable=status=>status==="available"||status==="check";
/** Cards whose module the server lets this session open, the role's own work area first, urgent cards before the rest. */
export function selectCards(statuses,workArea){
 const eligible=DASHBOARD_CARDS.filter(card=>card.module==="probe"||navigable(statuses?.[card.module]));
 const rank=card=>(card.module===workArea?0:2)+(card.urgent?0:1)+(card.module==="probe"?4:0);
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
 if(total!==undefined)return {count:total,more:false};
 const more=!!(body.nextCursor||body.next||body.hasMore||body.after||(body.page&&body.page.hasNext));
 return {count:body[key].length,more};
}

/** ready | empty | denied | login | unavailable. Only a successful, recognisable read may say "nothing waiting". */
export function cardPhase(status,body,listKey){
 if(status===401)return {phase:"login"};
 if(status===403||status===404)return {phase:"denied"};
 if(status<200||status>=300)return {phase:"unavailable"};
 const counted=countOf(body,listKey);
 if(!counted)return {phase:"unavailable"};
 return counted.count===0?{phase:"empty",count:0}:{phase:"ready",...counted};
}

export const DASHBOARD_TEXT=Object.freeze({
 en:{title:"Your work today",refresh:"Refresh",open:"Open",loading:"Loading…",empty:"Nothing waiting.",denied:"Your role cannot view this list.",login:"Sign in again to see this list.",unavailable:"Unavailable. This list could not be read, so this does not mean there is nothing waiting.",more:"more than",alert:"Needs attention",none:"No work lists are available for your role yet. Use the tasks below.",firstPage:"First page of results"},
 fr:{title:"Votre travail du jour",refresh:"Actualiser",open:"Ouvrir",loading:"Chargement…",empty:"Rien en attente.",denied:"Votre rôle ne permet pas de consulter cette liste.",login:"Reconnectez-vous pour voir cette liste.",unavailable:"Indisponible. Cette liste n’a pas pu être lue ; cela ne signifie pas qu’il n’y a rien en attente.",more:"plus de",alert:"À traiter",none:"Aucune liste de travail n’est disponible pour votre rôle. Utilisez les tâches ci-dessous.",firstPage:"Première page de résultats"},
});
