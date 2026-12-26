/** The parts of GET stay-details that say why a patient is in hospital. */
export type StayReasonRead={details?:{admissionReason?:string|null}|null;requestedReason?:string|null};
const words=(v:unknown)=>typeof v==="string"&&v.trim()?v:null;
/** What the ward wrote; while it wrote nothing, what the doctor wrote when asking for the admission. null when nobody gave a reason. */
export function stayReason(stay:StayReasonRead|null|undefined):string|null{return words(stay?.details?.admissionReason)??words(stay?.requestedReason);}
