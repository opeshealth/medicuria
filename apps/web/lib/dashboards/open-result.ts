/** The one result the doctor pressed on another page (My work, the queue tab "Results ready"), handed to the Results inbox in memory: like the patient
 * hand-over, no identifier reaches the address or the history. A message of the bell carries it in its address instead (?result=), which the inbox
 * removes as soon as it has read it. `sourceId` is the laboratory order or the imaging request. */
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let wanted:{id:string;at:number}|null=null;
export const resultId=(v:unknown):string|null=>typeof v==="string"&&ID.test(v)?v.toLowerCase():null;
export function handOffResult(id:string){const known=resultId(id);wanted=known?{id:known,at:Date.now()}:null;}
/** Read once; a hand-over older than a minute belongs to a page that never opened. */
export function takeResult():string|null{
 const w=wanted;wanted=null;
 return w&&Date.now()-w.at<60_000?w.id:null;
}
