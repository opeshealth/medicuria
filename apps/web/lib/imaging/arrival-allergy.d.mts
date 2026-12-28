// Sends an allergy told at the scan to the allergy record.
// Types only: the code and the reasons are in arrival-allergy.mjs; a change there is made here too.
export function toldAllergies(a:{contrast:string;drugs:string;latex:string},medicines:string,known:string|null|undefined,lang:"en"|"fr"):{save:string[];ask:string[]};
export function saveToldAllergies(x:{patientId:string;substances:readonly string[];newId:()=>string;call:(method:"POST",route:string,opts:{body:unknown})=>Promise<{ok:boolean;status:number;error?:string}>}):Promise<string[]>;
