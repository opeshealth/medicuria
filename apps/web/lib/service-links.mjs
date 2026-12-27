/**
 * Plain words for the hand-offs between services: which link it is, and why a hand-off was refused. Used by the pharmacy queue ("Not received by the
 * pharmacy") and by the administrator's card "Links between services". A code without words of its own is shown as it is, so nothing is hidden.
 */
/** @typedef {"en"|"fr"} Lang */
/** Error codes of the pharmacy feed relay and of the pharmacy service. */
const PHARMACY_REASONS={
 QUANTITY_NOT_REPRESENTABLE:["The quantity to give is too large or has too many decimals. The doctor writes it again.","La quantité à remettre est trop grande ou a trop de décimales. Le médecin la réécrit."],
 INVALID_QUANTITY:["The quantity to give is not usable. The doctor writes it again.","La quantité à remettre n’est pas utilisable. Le médecin la réécrit."],
 NO_DISPENSE_QUANTITY:["The prescription does not say how much to give. The doctor writes the quantity.","L’ordonnance ne dit pas quelle quantité remettre. Le médecin écrit la quantité."],
 UNIT_SYSTEM_REQUIRED:["The unit to give is missing or not known. The doctor chooses it again.","L’unité à remettre manque ou n’est pas connue. Le médecin la choisit de nouveau."],
 UNIT_MISMATCH:["The unit to give does not match its code. The doctor chooses it again.","L’unité à remettre ne correspond pas à son code. Le médecin la choisit de nouveau."],
 INVALID_CODE:["The pharmacy does not accept the medicine code.","La pharmacie n’accepte pas le code du médicament."],
 INVALID_TEXT:["A text of the prescription is missing or too long (patient, unit or priority).","Un texte de l’ordonnance manque ou est trop long (patient, unité ou priorité)."],
 MALFORMED_REQUEST:["The pharmacy could not read the prescription.","La pharmacie n’a pas pu lire l’ordonnance."],
 MALFORMED_SOURCE_EVENT:["The message names no prescription. It cannot be sent again: the doctor writes the prescription again.","Le message ne désigne aucune ordonnance. Il ne peut pas être renvoyé : le médecin réécrit l’ordonnance."],
 IDEMPOTENCY_COLLISION:["The pharmacy already has another message under this number.","La pharmacie a déjà un autre message sous ce numéro."],
 M13_UNREACHABLE:["The pharmacy service does not answer. It is tried again by itself.","Le service de la pharmacie ne répond pas. Un nouvel essai se fait tout seul."],
 TOKEN_UNAVAILABLE:["The link could not sign in to the pharmacy service. The administrator checks it.","La liaison n’a pas pu se connecter au service de la pharmacie. L’administrateur vérifie."],
 SOURCE_UNAVAILABLE:["The prescription could not be read. It is tried again by itself.","L’ordonnance n’a pas pu être lue. Un nouvel essai se fait tout seul."],
 GRANT_DENIED:["The link has no right at the pharmacy service. The administrator checks it.","La liaison n’a pas de droit au service de la pharmacie. L’administrateur vérifie."],
 PERMISSION_DENIED:["The link has no right at the pharmacy service. The administrator checks it.","La liaison n’a pas de droit au service de la pharmacie. L’administrateur vérifie."],
};
/** Error classes of the clinical hand-offs (clinical_outbox.last_error_class). */
const CLINICAL_REASONS={
 SINK_ERROR:["The other service refused the message.","L’autre service a refusé le message."],
 M37_REFUSED:["The message service refused the message.","Le service des messages a refusé le message."],
 M37_UNAVAILABLE:["The message service does not answer.","Le service des messages ne répond pas."],
};
const say=(pair,lang)=>pair[lang==="fr"?1:0];
/** @param {unknown} code @param {Lang} lang */
export function handOffReason(code,lang){
 const c=code==null?"":String(code).toUpperCase();
 if(!c)return say(["Not tried yet.","Pas encore essayé."],lang);
 const pair=PHARMACY_REASONS[c]??CLINICAL_REASONS[c];
 return pair?say(pair,lang):say(["Refused: ","Refusé : "],lang)+c;
}
/** What each clinical link carries, by one of the aggregate types it takes. */
const LINKS=[
 ["observation_alert","Critical vital signs to the doctor","Signes vitaux critiques au médecin"],
 ["lab_critical","Laboratory results and notices to the doctor","Résultats et avis du laboratoire au médecin"],
 ["triage_escalation","Triage escalations to the doctor on duty","Escalades du triage au médecin de garde"],
 ["consultation_takeover","Consultations taken over, to the first doctor","Consultations reprises, au premier médecin"],
 ["imaging_critical","Critical imaging findings to the doctor","Constats critiques d’imagerie au médecin"],
 ["nurse_doctor_report","Nurses’ reports to the doctor","Signalements des infirmiers au médecin"],
 ["nursing_task","Nursing task reminders","Rappels de tâches infirmières"],
 ["emergency_consent","Consent to ask for after an emergency","Consentement à demander après une urgence"],
 ["consultation_call","Calls to waiting patients by SMS","Appels des patients en attente par SMS"],
 ["consultation_intent","Patients held back until paid or measured","Patients retenus jusqu’au paiement ou aux mesures"],
 ["lab_result","Laboratory results to the health programmes","Résultats du laboratoire aux programmes de santé"],
 ["patient.merged","Merged patient files to the national health number service","Dossiers fusionnés au service du numéro national de santé"],
 ["patient","Patient identity to the other services","Identité du patient aux autres services"],
 ["patient_death","Deaths and changed identities to the appointments and the portal","Décès et identités modifiées aux rendez-vous et au portail"],
 ["theatre_change","Operations moved or cancelled, to the ward","Opérations déplacées ou annulées, au service"],
 ["maternity_caesarean","Caesarean requests to the theatre","Demandes de césarienne au bloc"],
 ["medication_question","Questions about medicines","Questions sur les médicaments"],
 ["nursing_incident","Incident reports","Signalements d’incidents"],
 ["observation_policy","New limits for vital signs to the person who confirms them","Nouvelles limites des signes vitaux à la personne qui les confirme"],
 ["bed","Bed board","Tableau des lits"],
];
/** @param {unknown} aggregates @param {Lang} lang */
export function linkName(aggregates,lang){
 const has=Array.isArray(aggregates)?aggregates.map(String):[];
 const hit=LINKS.find(([type])=>has.includes(type));
 return hit?hit[lang==="fr"?2:1]:say(["Clinical service to another service: ","Service clinique vers un autre service : "],lang)+(has.join(", ")||"—");
}
/** The timed checks of the clinical service. */
const TIMERS={
 LAB_CRITICAL:["Reminder of critical laboratory results nobody answered","Relance des résultats critiques du laboratoire sans réponse"],
 IMAGING_CRITICAL:["Reminder of critical imaging findings nobody answered","Relance des constats critiques d’imagerie sans réponse"],
 NURSING_TASKS:["Reminder of nursing tasks due or not done","Relance des tâches infirmières dues ou non faites"],
 THEATRE_CHANGES:["Reading of operations moved or cancelled, for the wards","Lecture des opérations déplacées ou annulées, pour les services"],
};
/** @param {unknown} kind @param {Lang} lang */
export function timerName(kind,lang){const pair=TIMERS[String(kind)];return pair?say(pair,lang):String(kind);}
/** What one undelivered clinical message was about, by event type. */
const EVENTS={
 "medication.order.allergy_stopped":["New allergy: prescription to check again","Nouvelle allergie : ordonnance à revoir"],"medication.order.pharmacy_refused":["Prescription refused by the pharmacy service","Ordonnance refusée par le service de pharmacie"],"nursing_theatre.case_changed":["Operation moved or cancelled","Opération déplacée ou annulée"],
 "lab.report.released":["Laboratory report ready","Compte rendu du laboratoire prêt"],"lab.report.amended":["Laboratory report corrected","Compte rendu du laboratoire corrigé"],
 "lab.critical.created":["Critical laboratory result","Résultat de laboratoire critique"],"lab.critical.escalated":["Critical laboratory result not acknowledged","Résultat de laboratoire critique sans accusé"],
 "lab.notice.order_returned":["Laboratory request returned","Demande de laboratoire renvoyée"],"lab.notice.specimen_rejected":["Laboratory sample rejected","Échantillon de laboratoire rejeté"],
 "lab.notice.results_ready":["Laboratory results ready","Résultats de laboratoire prêts"],"lab.notice.ward_results_ready":["Laboratory results ready, for the ward","Résultats de laboratoire prêts, pour le service"],
 "lab.notice.ward_results_corrected":["Laboratory report corrected, for the ward","Compte rendu du laboratoire corrigé, pour le service"],"lab.notice.result_withdrawn":["Laboratory result withdrawn","Résultat de laboratoire retiré"],
 "lab.notice.critical_team":["Critical laboratory result, for the responsible doctor and the ward","Résultat de laboratoire critique, pour le médecin responsable et le service"],"lab.notice.sample_closed":["Laboratory sample closed","Échantillon de laboratoire clos"],"lab.notice.outside_result":["Outside laboratory result","Résultat d’un laboratoire extérieur"],"lab.notice.analyser_fault":["Laboratory analyser fault","Panne d’automate du laboratoire"],
 "consultation.taken_over":["Consultation taken over by another doctor","Consultation reprise par un autre médecin"],"consultation.queue.called":["Call to a waiting patient","Appel d’un patient en attente"],"emergency.consent.not_possible":["Consent to ask for after an emergency","Consentement à demander après une urgence"],
};
/** @param {unknown} eventType @param {unknown} aggregateType @param {Lang} lang */
export function eventName(eventType,aggregateType,lang){
 const pair=EVENTS[String(eventType)];
 return pair?say(pair,lang):linkName([aggregateType],lang);
}
