/**
 * "Mark read" and "Mark all read" for the person's own M37 notifications, shared by the bell and the Notifications page.
 * Reading is not acknowledging: the service keeps the message's state, so a critical alert still needs Acknowledge and is still escalated.
 * Contract: contracts/openapi/medicuria-m37-notification-delivery-v1.json, POST connectors/M37/inbox/read. Marking twice changes nothing.
 */
import {csrfHeader} from "../clinical-bff";

/** The service takes at most 100 messages in one call. */
const BATCH=100;

/** Returns the ids the service confirmed; an id that is missing was not marked and must stay unread on screen. */
export async function markNoticesRead(ids:readonly string[]):Promise<ReadonlySet<string>>{
 const done=new Set<string>();
 for(let from=0;from<ids.length;from+=BATCH){
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/inbox/read",{method:"POST",credentials:"same-origin",
    headers:{Accept:"application/json","Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({itemIds:ids.slice(from,from+BATCH)})});
   if(!r.ok)continue;
   const body=await r.json() as {read?:unknown};
   if(Array.isArray(body.read))for(const id of body.read)if(typeof id==="string")done.add(id);
  }catch{/* not confirmed: these stay unread */}
 }
 return done;
}

/** The read and acknowledgement facts of one inbox row. actionRequired is the server's rule; a server that does not send it yet gets the old one. */
export function noticeFacts(x:Record<string,unknown>):{acked:boolean;read:boolean;actionRequired:boolean;noteRequired:boolean}{
 const acked=x.acknowledged===true||x.read===true||x.state==="ACKNOWLEDGED"||x.status==="ACKNOWLEDGED"||x.status==="READ";
 const state=String(x.state??x.status??"").toUpperCase(),severity=String(x.severity??x.priority??"").toUpperCase();
 const actionRequired=!acked&&(typeof x.actionRequired==="boolean"?x.actionRequired
  :state==="DELIVERED"||state==="ESCALATED"||!!(x.local_escalated_at??x.localEscalatedAt)||severity==="CRITICAL");
 return {acked,read:acked||typeof x.read_at==="string",actionRequired,noteRequired:!acked&&x.noteRequired===true};
}
