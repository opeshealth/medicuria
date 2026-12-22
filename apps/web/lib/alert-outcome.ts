/**
 * Did an urgent M37 message really reach somebody? A saved message is only a request to send: the receiver may not be named, or
 * nobody may be on duty, and the service records that only once it has tried. So "told" is said only for a delivered message.
 * Anything else within the wait (still queued, not listed, not readable) is "unsure", and the screen asks the person to call.
 */
export type AlertOutcome="told"|"held"|"unsure";
type SentItem={item_id:string;state?:string;held_reason?:string|null};
const REACHED=new Set(["DELIVERED","ACKNOWLEDGED"]);

/** What one row of the sender's own "sent" list proves; null while the service is still trying. */
export function readOutcome(item:SentItem|undefined):AlertOutcome|null{
 if(!item)return null;
 if(item.held_reason)return "held";
 return REACHED.has(item.state??"")?"told":null;
}
/** The service delivers every 10 seconds by default, so the wait covers one full pass. Reads the sent list until the message is delivered or held, at most `tries` times. */
export async function alertOutcome(id:unknown,{tries=10,everyMs=1500}:{tries?:number;everyMs?:number}={}):Promise<AlertOutcome>{
 if(typeof id!=="string")return "unsure";
 for(let n=0;n<tries;n++){
  if(n)await new Promise(done=>setTimeout(done,everyMs));
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/sent?limit=25",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   const rows=r.ok?await r.json() as unknown:null;
   const seen=readOutcome(Array.isArray(rows)?(rows as SentItem[]).find(m=>m.item_id===id):undefined);
   if(seen)return seen;
  }catch{/* not readable now: ask again, never assume it arrived */}
 }
 return "unsure";
}
