/** Persist only opaque work identifiers. Authorization and the final outcome belong to the service. */
import {uuidV4} from "../uuid.ts";
export type PendingIntent = {key:string; fingerprint:string; created:number};
type IntentMap = Record<string,PendingIntent>;
export type IntentStorage = {getItem:(key:string)=>string|null; setItem:(key:string,value:string)=>void};
type Serialized = <T>(key:string,work:()=>Promise<T>)=>Promise<T>;

async function digest(value:string){
 const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
 return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,"0")).join("");
}

/**
 * Remembers referral commands not yet answered, so that a retry after a lost answer uses the same key and makes no second referral. A
 * changed form is refused while the earlier one for that patient and hospital is open. Holds fingerprints only, no patient data.
 */
export function referralIntents(scope:string, storage:IntentStorage, exclusive:Serialized){
 if(!/^[a-f0-9]{64}$/.test(scope))throw Error("referral_scope_unavailable");
 const root = "medicuria.referral.pending.v1."+scope;
 const read = ():IntentMap => {
  const raw = storage.getItem(root);
  if(raw===null)return {};
  const items = JSON.parse(raw);
  if(!items||Array.isArray(items)||typeof items!=="object"||Object.entries(items).some(([lane,entry])=>{
   const item=entry as PendingIntent;
   return !/^[a-f0-9]{64}$/.test(lane)||!item||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(item.key)||
    !/^[a-f0-9]{64}$/.test(item.fingerprint)||!Number.isSafeInteger(item.created);
  }))throw Error("referral_pending_unreadable");
  return items;
 };
 return {
  list:()=>Object.values(read()).sort((a,b)=>a.created-b.created),
  async begin(route:string,body:object){
   const data=body as Record<string,unknown>;
   // Separate patients and destinations may proceed independently, including during a service outage.
   const subject = route==="create"?[route,data.patientRef,data.recipientFacility]:[route];
   const lane = await digest(JSON.stringify([scope,...subject]));
   const fingerprint = await digest(JSON.stringify([scope,route,body]));
   return exclusive(root,async()=>{
    const entries=read(),previous=entries[lane];
    if(previous){
     if(previous.fingerprint!==fingerprint)throw Error("referral_pending_changed");
     return previous;
    }
    const item={key:uuidV4(),fingerprint,created:Date.now()};
    entries[lane]=item;
    storage.setItem(root,JSON.stringify(entries)); // Commit the key before sending anything.
    return item;
   });
  },
  async finish(key:string){
   await exclusive(root,async()=>{
    const entries=read();
    for(const [lane,item] of Object.entries(entries)){
     if(item.key===key)delete entries[lane];
    }
    storage.setItem(root,JSON.stringify(entries));
   });
  }
 };
}

export function browserReferralIntents(scope:string){
 if(!navigator.locks||!crypto.subtle)throw Error("referral_storage_unavailable");
 return referralIntents(scope,window.localStorage,(key,work)=>navigator.locks.request(key,work));
}
