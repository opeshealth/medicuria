/** The parts of GET stay-details that say why a patient is in hospital. */
export type StayReasonRead={details?:{admissionReason?:string|null}|null;requestedReason?:string|null};
const words=(v:unknown)=>typeof v==="string"&&v.trim()?v:null;
/** The doctor who gets the results, only when the ward named another one beside the visit; null when it is the same person. */
export function resultsDoctor(d:{responsibleDoctorId?:string|null;visitDoctorId?:string|null}|null|undefined):string|null{
 return d?.visitDoctorId&&d.visitDoctorId.toLowerCase()!==d.responsibleDoctorId?.toLowerCase()?d.visitDoctorId:null;
}
export const RESULTS_GO_TO:[string,string]=["Results go to","Résultats envoyés à"];
/** What the ward wrote; while it wrote nothing, what the doctor wrote when asking for the admission. null when nobody gave a reason. */
export function stayReason(stay:StayReasonRead|null|undefined):string|null{return words(stay?.details?.admissionReason)??words(stay?.requestedReason);}
