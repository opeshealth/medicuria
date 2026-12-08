/**
 * Governed scheduling reasons (administrative, no clinical content): why a slot is blocked and why an appointment is cancelled or missed.
 * Offered as pick lists instead of typed codes, with a label in each language; a code not in the list (older data) still shows, in words.
 * Candidate for admin-panel configuration.
 */
export type SchedulingReason={code:string;en:string;fr:string};
export const BLOCK_REASONS:readonly SchedulingReason[]=[
 {code:"MAINTENANCE",en:"Equipment or room maintenance",fr:"Maintenance de l'équipement ou de la salle"},
 {code:"STAFF_UNAVAILABLE",en:"Staff unavailable",fr:"Personnel indisponible"},
 {code:"EMERGENCY_HOLD",en:"Held for emergencies",fr:"Réservé aux urgences"},
 {code:"TRAINING",en:"Training or meeting",fr:"Formation ou réunion"},
 {code:"PUBLIC_HOLIDAY",en:"Public holiday",fr:"Jour férié"},
 {code:"OTHER_ADMINISTRATIVE",en:"Other administrative reason",fr:"Autre motif administratif"}];
export const CLOSURE_REASONS:readonly SchedulingReason[]=[
 {code:"PATIENT_REQUEST",en:"Patient asked to cancel",fr:"Annulation demandée par le patient"},
 {code:"PATIENT_DID_NOT_ATTEND",en:"Patient did not attend",fr:"Patient absent"},
 {code:"CLINICIAN_UNAVAILABLE",en:"Clinician unavailable",fr:"Praticien indisponible"},
 {code:"RESOURCE_UNAVAILABLE",en:"Room or equipment unavailable",fr:"Salle ou équipement indisponible"},
 {code:"BOOKED_IN_ERROR",en:"Booked in error",fr:"Réservé par erreur"},
 {code:"RESCHEDULED",en:"Moved to another time",fr:"Reporté à un autre moment"}];
const words=(c:string)=>{const s=c.replace(/_/g," ").toLowerCase();return s?s[0].toUpperCase()+s.slice(1):"—";};
export const reasonLabel=(list:readonly SchedulingReason[],code:string|null|undefined,lang:"en"|"fr")=>{
 if(!code)return "—";
 const hit=list.find(r=>r.code===code);return hit?hit[lang]:words(code);
};
