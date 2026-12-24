// Registers an emergency arrival of a patient already on file.
// Types only: the code and the reasons are in emergency-known.mjs; a change there is made here too.
export function knownHits(body:unknown):{id:string;label:string}[];
export function knownEmergencyBody(patientId:string,ids:{caseId:string;commandId:string},arrival:string,companionName?:string):{commandId:string;arrivalMode:string;patientId:string;caseId:string;companionName?:string};
