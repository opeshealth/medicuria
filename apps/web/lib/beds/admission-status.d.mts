export type AdmissionRead={phase:"loading"}|{phase:"denied"}|{phase:"failed"}|{phase:"none"}|{phase:"admitted";ward:string;bed:string;assignedAt:string|null};
export function admissionFrom(reads:({ok:true;data:{ward?:string;bed?:string;assignedAt?:string}}|{ok:false;status:number})[]):AdmissionRead;
