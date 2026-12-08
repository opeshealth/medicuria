/**
 * The ward a nurse last chose, remembered on this device so the bed board and the nursing worklist reopen on it. Holds a ward identifier
 * only (no patient data). Safe on the server: without a browser it reads nothing and writes nothing.
 */
const KEY="medicuria.nurse.ward";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function readSavedWard():string|null{
 if(typeof window==="undefined")return null;
 try{const v=window.localStorage.getItem(KEY);return v&&UUID.test(v)?v.toLowerCase():null;}catch{return null;}
}
export function saveWard(id:string):void{
 if(typeof window==="undefined"||!UUID.test(id))return;
 try{window.localStorage.setItem(KEY,id.toLowerCase());}catch{/* private mode: the ward is chosen again next time */}
}
