/**
 * What the goods receipt form can fill in from the order itself (GET M21/procurement/{itemId}): the line still to arrive, what is left of it, its
 * stock item, the unit it was ordered in and the usual bin. What was really counted, the batch and the expiry date are never filled in.
 */
type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
const n=(v:unknown)=>{const x=typeof v==="number"?v:s(v)?Number(v):0;return Number.isFinite(x)?x:0;};
const rows=(v:unknown):Row[]=>Array.isArray(v)?v as Row[]:[];
export type OpenLine={lineNo:number;description:string;ordered:number;received:number;left:number;stockItemId:string;unit:string};

/**
 * The lines of an order of which something may still arrive, in the order they were written. The service says how much (toReceive), because refused goods
 * may be delivered again; without its answer, what was ordered less what was delivered.
 */
export function openLines(doc:unknown):OpenLine[]{
 const d=(doc??{}) as Row,receipts=rows(d.receipts),open=Array.isArray(d.toReceive)?rows(d.toReceive):null;
 return rows(d.lines).map(l=>{
  const lineNo=n(l.lineNo),ordered=n(l.quantity),received=receipts.filter(r=>n(r.line_no)===lineNo).reduce((t,r)=>t+n(r.quantity_received),0);
  return {lineNo,description:s(l.description),ordered,received,left:open?n(open.find(o=>n(o.lineNo)===lineNo)?.quantity):Math.max(0,ordered-received),stockItemId:s(l.stockItemId),unit:s(l.unit)};
 }).filter(l=>l.left>0);
}
/** The next receipt number of an order: the order number and how many receipts it has. It can be changed; the service refuses one already used. */
export function nextReceiptNumber(purchaseRef:unknown,doc:unknown):string{
 const ref=s(purchaseRef).replace(/[^A-Za-z0-9_.:-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,60);
 if(!ref)return "";
 const used=new Set(rows(((doc??{}) as Row).receipts).map(r=>s(r.receipt_ref)));
 let next=used.size+1;while(used.has(`GRN-${ref}-${next}`))next++;
 return `GRN-${ref}-${next}`;
}
/** Usual answers for one line, as field values of the form. `items` are the stock items read by the page. */
export function receiptDefaults(line:OpenLine,doc:unknown,items:Row[]):Record<string,string>{
 const item=items.find(i=>s(i.itemId)===line.stockItemId),bought=s(item?.purchaseUnit);
 // The bin used for this item at its last receipt on this order, or the item's own bin.
 const lastBin=rows(((doc??{}) as Row).receipts).filter(r=>s(r.stock_item_id)===line.stockItemId&&line.stockItemId).map(r=>s(r.bin_code)).filter(Boolean).at(-1);
 // A line ordered in packs is received in packs; the service turns them into issue units with the item's own pack factor.
 const packs=!!line.unit&&line.unit===bought&&line.unit!==s(item?.issueUnit)&&n(item?.packFactor)>0;
 return {lineNo:String(line.lineNo),itemId:line.stockItemId,bin:lastBin||s(item?.defaultBin),purchaseUnits:packs?"true":""};
}
/**
 * Whether the service will ask for a reason and another person's approval: the batch expires before the longer of the hospital's two limits
 * (settings expiry_warning_days and receipt_min_shelf_life_days). null when the settings could not be read: the page then shows the fields without asking.
 */
export function isShortDated(expiry:string|undefined,today:string,settings:{key?:string;value?:unknown}[]|null):boolean|null{
 if(!expiry||!/^\d{4}-\d{2}-\d{2}$/.test(expiry))return false;
 const days=["expiry_warning_days","receipt_min_shelf_life_days"].map(k=>settings?.find(x=>x.key===k)?.value).map(v=>v===undefined||v===null||v===""?NaN:Number(v));
 if(days.some(d=>!Number.isFinite(d)))return null;
 const limit=new Date(Date.parse(today+"T00:00:00Z")+Math.max(...days)*86400000).toISOString().slice(0,10);
 return expiry<limit;
}
export type ShortDatedRule="OTHER_PERSON_NAMED"|"OTHER_PERSON_CONFIRMS"|"RECEIVER_ALONE";
/** Who accepts a delivery that expires soon (setting short_dated_acceptance). Unread or unknown: another person is named, as by default. */
export function shortDatedRule(settings:{key?:string;value?:unknown}[]|null):ShortDatedRule{
 const v=settings?.find(x=>x.key==="short_dated_acceptance")?.value;
 return v==="OTHER_PERSON_CONFIRMS"||v==="RECEIVER_ALONE"?v:"OTHER_PERSON_NAMED";
}
/** The receipt number that closes an order: its last receipt, once every line has arrived and the order still waits. Goods refused count as arrived here:
 * an order can be closed without waiting for their replacement, which may still come afterwards. Empty: nothing to close. */
export function receiptToClose(doc:unknown):string{
 const d=(doc??{}) as Row;
 return s(d.status)==="ORDERED"&&rows(d.lines).length>0&&!openLines({...d,toReceive:undefined}).length?s(rows(d.receipts).at(-1)?.receipt_ref):"";
}
/** Whether the receipt just saved holds this line until it is released (the service decides: the hospital's setting, short expiry). */
export function heldAfterReceipt(doc:unknown,receiptRef:string,lineNo:string|number):boolean{
 return rows(((doc??{}) as Row).receipts).some(r=>s(r.receipt_ref)===receiptRef&&n(r.line_no)===Number(lineNo)&&s(r.intake_state)==="HELD");
}
/** The jobs that may release goods, each once, in the reader's language; never the person who received them. "" when no job is known. */
export function releaseJobs(people:Row[],names:{userRef:string;role:string}[],receiver:string|null|undefined,title:(role:string)=>string):string{
 const not=s(receiver).toLowerCase(),jobs=people.map(p=>s(p.actorId).toLowerCase()).filter(x=>x&&x!==not)
  .map(x=>s(names.find(e=>e.userRef.toLowerCase()===x)?.role)).filter(Boolean).map(title);
 return [...new Set(jobs)].sort().join(", ");
}
/** What to say while received goods wait. "own": the hospital lets the person who received them check them too. */
export function waitsForRelease(jobs:string,fr:boolean,own=false):string{
 if(own)return fr?"Bloqué jusqu’au contrôle et à la libération.":"Held until it is checked and released.";
 return fr?"Bloqué jusqu’à ce qu’une autre personne le libère"+(jobs?" : "+jobs:"")+".":"Held until another person releases it"+(jobs?": "+jobs:"")+".";
}
/** What is still missing before the receipt can be saved, by field name. Stock needs its batch and its bin, as the service asks. */
export function receiptMissing(v:Record<string,string|undefined>,lineHasItem:boolean,shortDated:boolean|null=false,rule:ShortDatedRule="OTHER_PERSON_NAMED"):string[]{
 const whole=(x?:string)=>/^\d+$/.test((x??"").trim()),out:string[]=[];
 // Codes as the service takes them: letters, digits and _ . : / - without spaces.
 const code=(x?:string)=>/^[A-Za-z0-9_.:/-]{1,160}$/.test((x??"").trim());
 if(!v.order)out.push("order");
 if(!whole(v.lineNo))out.push("line");
 if(!whole(v.received))out.push("received");
 if(!whole(v.accepted)||Number(v.accepted)>Number(v.received))out.push("accepted");
 // The service refuses "Good" when a part is not accepted, and "Damaged" or "Rejected" when everything is.
 else if(whole(v.received)){const all=Number(v.accepted)===Number(v.received),c=v.condition||"GOOD";if(all?c==="DAMAGED"||c==="REJECTED":c==="GOOD")out.push("condition");}
 if((v.itemId||lineHasItem)&&Number(v.accepted)>0){if(!code(v.lot))out.push("lot");if(!code(v.bin))out.push("bin");}
 if(shortDated&&(v.itemId||lineHasItem)&&Number(v.accepted)>0){if((v.shortReason??"").trim().length<5)out.push("shortReason");if(rule!=="RECEIVER_ALONE"&&!v.shortBy)out.push("shortBy");}
 if(!code(v.receiptRef))out.push("ref");
 return out;
}
