/** The patient a clinician chose on one screen, handed to the next clinical screen in memory only: never in a URL or browser storage, read once, valid for a minute. */
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
let pending:{patient:string;expires:number}|null=null;
export function setPatientHandoff(patient:string,now=Date.now()){pending=UUID.test(patient)?{patient:patient.toLowerCase(),expires:now+60_000}:null;}
export function takePatientHandoff(now=Date.now()):string|null{const value=pending;pending=null;return value&&value.expires>=now?value.patient:null;}
