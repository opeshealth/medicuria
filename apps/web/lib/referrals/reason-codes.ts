/**
 * Administrative referral reasons offered as a governed pick list. These are
 * routing categories, not clinical findings; the clinical detail travels in the
 * signed summary note the referrer chooses. The server still validates the code
 * shape. Candidate for admin-panel configuration (hospital reason groups).
 */
export type ReferralReason={code:string;en:string;fr:string};
export const REFERRAL_REASONS:readonly ReferralReason[]=[
 {code:"SPECIALIST_REVIEW",en:"Specialist review",fr:"Avis spécialisé"},
 {code:"DIAGNOSTIC_WORKUP",en:"Diagnostic work-up",fr:"Bilan diagnostique"},
 {code:"PROCEDURE_OR_SURGERY",en:"Procedure or surgery",fr:"Intervention ou chirurgie"},
 {code:"SERVICE_NOT_AVAILABLE",en:"Service not available here",fr:"Service non disponible ici"},
 {code:"CONTINUING_CARE",en:"Continuing care closer to home",fr:"Suivi plus près du domicile"},
 {code:"SECOND_OPINION",en:"Second opinion",fr:"Second avis"},
 {code:"PATIENT_REQUEST",en:"Patient request",fr:"Demande du patient"}];
export const isReferralReason=(code:string)=>REFERRAL_REASONS.some(r=>r.code===code);
export const referralReasonLabel=(code:string,lang:"en"|"fr")=>REFERRAL_REASONS.find(r=>r.code===code)?.[lang]??code.replace(/_/g," ").toLowerCase();
export const DOCUMENT_KIND_LABELS:Record<string,{en:string;fr:string}>={
 CLINICAL_SUMMARY:{en:"Clinical summary",fr:"Résumé clinique"},
 CONSULTATION_NOTE:{en:"Consultation note",fr:"Note de consultation"},
 DISCHARGE_SUMMARY:{en:"Discharge summary",fr:"Résumé de sortie"},
 PROCEDURE_NOTE:{en:"Procedure note",fr:"Compte rendu d'intervention"},
 RESULTS_SUMMARY:{en:"Results summary",fr:"Synthèse des résultats"},
 OTHER_NOTE:{en:"Other signed note",fr:"Autre note signée"}};
/** How the patient travels at handover: an administrative list (no clinical content). Candidate for admin-panel configuration. */
export const TRANSPORT_MODES:readonly ReferralReason[]=[
 {code:"AMBULANCE_ADVANCED",en:"Ambulance with advanced life support",fr:"Ambulance médicalisée"},
 {code:"AMBULANCE_BASIC",en:"Ambulance with basic life support",fr:"Ambulance non médicalisée"},
 {code:"HOSPITAL_VEHICLE",en:"Hospital vehicle",fr:"Véhicule de l'hôpital"},
 {code:"PRIVATE_VEHICLE",en:"Private vehicle",fr:"Véhicule personnel"},
 {code:"PUBLIC_TRANSPORT",en:"Public transport",fr:"Transport public"},
 {code:"WALKING",en:"On foot",fr:"À pied"}];
