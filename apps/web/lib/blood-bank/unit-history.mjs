/**
 * The history of a blood bag and of a blood request as lines for the register: what happened, when, and by whom. Nothing is worked out: the bag's lines
 * are the service's own trace, the request's lines are the moments kept on the request.
 */
const b=(en,fr)=>({en,fr});
export const UNIT_STEP={RECEIVE:b("Received","Reçue"),RECORD_SCREENING:b("Screening results written","Résultats du dépistage notés"),SCREEN_REVIEW:b("Screening checked","Dépistage vérifié"),
 QUARANTINE:b("Put on hold","Mise en attente"),DISCARD:b("Destroyed","Détruite"),RESERVE:b("Kept for a patient","Réservée pour un patient"),RELEASE_RESERVATION:b("Reservation ended","Réservation terminée"),
 ISSUE:b("Issued","Délivrée"),ISSUE_WITHOUT_PAYMENT:b("Issued without payment","Délivrée sans paiement"),ISSUE_ONE_PERSON:b("Issued and carried by one person","Délivrée et transportée par la même personne"),
 ISSUE_UNPAID_ONE_PERSON:b("Issued without payment and carried by one person","Délivrée sans paiement et transportée par la même personne"),
 RETURN:b("Returned to the blood bank","Rendue à la banque de sang"),RECEIVE_ON_WARD:b("Received on the ward","Reçue dans le service"),RETURN_REVIEW:b("Return checked","Retour vérifié"),
 SCREEN_REVIEW_ONE_PERSON:b("Screening checked by one person","Dépistage vérifié par une seule personne"),RETURN_REVIEW_ONE_PERSON:b("Return checked by one person","Retour vérifié par une seule personne"),
 BEDSIDE_CHECK_ONE_PERSON:b("Second bedside check by the same person","Second contrôle au lit par la même personne"),REVIEW_REACTION_ONE_PERSON:b("Reaction reviewed by the person who reported it","Réaction revue par la personne qui l’a signalée"),
 BEDSIDE_CHECK:b("Checked at the bedside","Vérifiée au lit du patient"),ADMINISTER:b("Transfusion started","Transfusion démarrée"),RECORD_OBSERVATION:b("Observations recorded","Constantes notées"),
 REPORT_REACTION:b("Reaction reported","Réaction signalée"),ESCALATE_REACTION:b("Doctor told","Médecin prévenu"),REVIEW_REACTION:b("Reaction reviewed","Réaction revue"),COMPLETE_TRANSFUSION:b("Transfusion finished","Transfusion terminée")};
const plain=code=>{const w=String(code??"").replaceAll("_"," ").toLowerCase();return w.charAt(0).toUpperCase()+w.slice(1);};
/** trace: the service's ledger, oldest first. nameOf: a person's name from the reference. */
export const unitLog=(trace,nameOf)=>trace.map(e=>({at:e.occurredAt,by:nameOf(e.actorId),what:UNIT_STEP[e.action]??b(plain(e.action),plain(e.action))}));
const DECIDED={ACKNOWLEDGED:b("Seen by the blood bank","Vue par la banque de sang"),CROSSMATCHED:b("Cross-match done","Épreuve de compatibilité faite"),RESERVED:b("Blood kept for the patient","Sang réservé pour le patient"),
 ISSUED:b("Blood issued","Sang délivré"),CLOSED:b("Closed","Clôturée"),CANCELLED:b("Cancelled","Annulée"),REFUSED:b("Cannot supply","Indisponible")};
/** A request keeps the moment it was asked and its last decision; `between` are other dated lines (the emergency release). */
export function requestLog(x,nameOf,between=[]){
 const last=DECIDED[String(x.status??"").toUpperCase()];
 return [...(x.createdAt?[{at:x.createdAt,by:nameOf(x.requestedBy),what:b("Requested","Demandée")}]:[]),...between,
  ...(x.decidedAt&&last?[{at:x.decidedAt,by:nameOf(x.decidedBy),what:last,...(x.refusalReason?{note:x.refusalReason}:{})}]:[])]
  .sort((p,q)=>(Date.parse(p.at)||0)-(Date.parse(q.at)||0));
}
