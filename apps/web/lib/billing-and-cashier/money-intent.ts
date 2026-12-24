import {uuidV4} from "../uuid.ts";
/**
 * One key per intention to record a deposit or a direct payment: the same account, amount and way to pay keep their key until the service has
 * answered, also after the page was loaded again. The service records one key once (m19_folio_deposits.business_key, V1324), so a lost answer never
 * becomes money recorded twice. Only a short print of the intention and the random key are kept, in this tab's session storage: no name, no patient
 * reference, no amount. They go with the answer, at sign-out, and after half an hour (a later payment of the same amount is a new one).
 */
const PREFIX="medicuria.money.v1.";
const KEEP_MS=30*60*1000;
type Kept={key:string;at:number};
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const memory=new Map<string,string>();
const inMemory:Store={getItem:k=>memory.get(k)??null,setItem:(k,v)=>{memory.set(k,v);},removeItem:k=>{memory.delete(k);}};
function browserStore():Store{try{if(typeof window!=="undefined"&&window.sessionStorage)return window.sessionStorage;}catch{/* storage refused: this page load only */}return inMemory;}

/** A short print of the parts (cyrb53), so that the patient's account reference is never readable in the storage. */
function print(text:string):string{
 let a=0xdeadbeef,b=0x41c6ce57;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677);}
 a=Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909);b=Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909);
 return (4294967296*(2097151&b)+(a>>>0)).toString(36);
}
export type MoneyIntent={
 /** Sent as businessKey. */
 key:string;
 /** True when this very intention was sent before and no answer came. */
 again:boolean;
 /** The service answered (recorded, or refused by a rule): the next one is a new intention. A lost answer or a session that ended keeps the key. */
 answered:(result:{ok:boolean;kind?:string})=>void;
};
export function moneyIntent(parts:readonly (string|number)[],store:Store=browserStore(),now:()=>number=Date.now):MoneyIntent{
 const name=PREFIX+print(JSON.stringify(parts));
 let kept:Kept|null=null;
 try{const x=JSON.parse(store.getItem(name)??"null") as Kept|null;if(x&&typeof x.key==="string"&&typeof x.at==="number"&&now()-x.at<KEEP_MS)kept=x;}catch{/* unreadable: a new intention */}
 const key=kept?.key??uuidV4();
 if(!kept)try{store.setItem(name,JSON.stringify({key,at:now()}));}catch{/* storage full: the key lives for this attempt only */}
 return {key,again:!!kept,answered:r=>{if(r.ok||["conflict","invalid","notconfigured","notfound"].includes(r.kind??""))try{store.removeItem(name);}catch{/* nothing was kept */}}};
}
if(typeof window!=="undefined")window.addEventListener("medicuria:session-reset",event=>{
 // The same person after signing in again: a payment whose answer was lost keeps its key.
 if((event as CustomEvent<{samePerson?:boolean}|null>).detail?.samePerson)return;
 memory.clear();
 try{for(let i=window.sessionStorage.length-1;i>=0;i--){const k=window.sessionStorage.key(i);if(k?.startsWith(PREFIX))window.sessionStorage.removeItem(k);}}catch{/* storage refused */}
});
