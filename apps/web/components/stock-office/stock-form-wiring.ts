/**
 * Drawn stock-office forms (stock-forms-generated.ts) that an existing M21/M22 service command records.
 * Each entry turns the drawn fields plus the open record into one POST on the operations proxy; the server checks permission,
 * facility (RLS), the second person where the workflow needs one, writes the audit record and the outbox in the same transaction.
 * commandId is made once per opened dialog, so a retry after a lost reply never records twice.
 * A form not listed here keeps its drawn fields, disabled, with its "Not connected" line.
 */
export type WireRow=Record<string,unknown>;
export type Wire={
 /** Record key the service needs (null for a page form). */
 key:string|null;
 /** Path under the operations proxy, from the record id. */
 path:(id:string)=>string;
 /** Body from the drawn field values; return a string to refuse with that message key. */
 body:(v:Record<string,string>,row:WireRow)=>Record<string,unknown>|string;
 /** Generic M21/M22 transition: the item's current version is read first (optimistic lock). */
 transition?:string;
 /** Further record keys (ids from the service) the form needs besides key; without them the form stays Not connected. */
 alsoNeeds?:string[];
 /** Drawn field values shown when the dialog opens, from the selected service row (edit forms). */
 prefill?:(row:WireRow)=>Record<string,string>;
 /** What the person must still know after the form was saved [EN, FR], from the service's answer; null when nothing is left. */
 after?:(answer:WireRow)=>[string,string]|null;
};
const OFFICE="M22/stores/office/";
const t=(v:string|undefined)=>(v??"").trim();
const join=(...p:(string|undefined)[])=>p.map(t).filter(Boolean).join(" — ");
/** Refusal that names the field whose number cannot be read ("unread:price"): the form shows its label and how to write it. */
export const UNREAD="unread:";
/** The first of these fields that holds something other than a whole number; null when all can be read or are empty. */
const unread=(v:Record<string,string>,...keys:string[]):string|null=>{const k=keys.find(x=>t(v[x])&&!/^\d+$/.test(t(v[x]).replace(/\s/g,"")));return k?UNREAD+k:null;};
const checked=(v:string|undefined)=>v==="true"||v==="on"||v==="1";

/** The most lines one purchase requisition takes (the service: two named lines and 48 more). */
export const REQUISITION_LINES=50;
/**
 * "Edit item": the corrected name and category, for the step that changes them (POST M22/stores/office/items/{itemId}/identity). null when
 * neither changed: nothing is sent. The version read with the item travels with the change, so a change made by somebody else in between is
 * refused and not overwritten. `same`: the person confirmed that an item of the same name is another one.
 */
export function itemIdentity(v:Record<string,string>,row:WireRow):{title:string;stockClass:string;expectedVersion:number;confirmSimilarName:boolean}|null|string{
 const was=String(row.title??""),wasClass=String(row.stockClass??""),title=(v.n??"").trim().replace(/\s+/g," ")||was,stockClass=(v.cs??"").trim()||wasClass;
 if(title===was&&stockClass===wasClass)return null;
 if(title.length>240||!stockClass)return "fields_required";
 const version=Number(row.itemVersion);
 if(row.itemVersion===null||row.itemVersion===undefined||!Number.isInteger(version)||version<1)return "item_not_read";
 return {title,stockClass,expectedVersion:version,confirmSimilarName:v.same==="1"||v.same==="true"||v.same==="on"};
}
/** Keyed by "<page>/<form id>". */
export const STOCK_WIRES:Record<string,Wire>={
 "loans-and-consignment/loanok":{key:"loanId",path:id=>OFFICE+"loans/"+id+"/approve",body:v=>checked(v.ok)?{}:"confirm_required"},
 "quality-complaints/cmprep":{key:"complaintId",path:id=>OFFICE+"complaints/"+id+"/report",
  body:v=>t(v.auth)?{reportedTo:join(v.auth,v.ref)}:"reported_to_required"},
 "quality-complaints/cmpclose":{key:"complaintId",path:id=>OFFICE+"complaints/"+id+"/close",
  body:v=>{const o=join(v.d,v.ph,v.note);return o?{outcome:o}:"outcome_required";}},
 "disposal/dspok":{key:"disposalId",path:id=>OFFICE+"disposals/"+id+"/decision",body:v=>({accept:true,note:t(v.note)||null})},
 "transfers/accept":{key:"transferId",path:id=>OFFICE+"transfers/"+id+"/receive",body:v=>({note:join(v.who,v.bin)||null})},
 "purchase-requisitions/prok":{key:"itemId",path:id=>"M21/items/"+id+"/transitions",transition:"APPROVE",body:v=>t(v.note)?{description:t(v.note)}:{}},
 "purchase-requisitions/prno":{key:"itemId",path:id=>"M21/items/"+id+"/transitions",transition:"REJECT",
  body:v=>t(v.note)?{description:t(v.note)}:"reason_required"},
 "stock-counts/countok":{key:"countId",path:id=>OFFICE+"counts/"+id+"/sign",body:v=>t(v.code)?{reasonCode:t(v.code).toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,40),reason:t(v.why)||null}:"reason_required"},
 /** Suspension or reinstatement is asked for; another person confirms it with supok (V1316, status-requests). */
 "suppliers/supst":{key:"supplierId",path:id=>"M21/procurement/forms/suppliers/"+id+"/status-requests",
  body:(v,row)=>t(v.why).length>=5?{to:row.status==="SUPPLIER_SUSPENDED"?"SUPPLIER_QUALIFIED":"SUPPLIER_SUSPENDED",reason:t(v.why)}:"reason_required"},
};

/** Stock office forms register (V900, POST M22/stores/office/forms): the picked reference is the subject, the drawn fields are kept. */
const CODE=/^[A-Za-z0-9_.:/-]{1,160}$/;
const rowRef=(row:WireRow,keys:string[])=>{for(const k of keys){const v=row[k];if(typeof v==="string"&&CODE.test(v.trim()))return v.trim();}return "";};
type RegOpts={subject?:string;rowKeys?:string[];witness?:string;need?:string[];confirm?:string;rowId?:string;rowIdRequired?:boolean};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A batch picked from the service list is "itemId|bin|lot" (stock-form-options.ts); a plain value is a lot or other reference. */
export function batchParts(v:string):{itemId:string;bin:string;lot:string}{
 const p=v.split("|");
 return p.length===3&&UUID.test(p[0])?{itemId:p[0],bin:p[1],lot:p[2]}:{itemId:"",bin:"",lot:v};
}
/** Wires a form that is kept as an entry in the stock office register and has no table of its own. */
function reg(kind:string,page:string,o:RegOpts={}):Wire{
 return {key:null,path:()=>OFFICE+"forms",body:(v,row)=>{
  if(o.confirm&&!checked(v[o.confirm]))return "confirm_required";
  for(const n of o.need??[])if(!t(v[n]))return n==="why"||n==="n"||n==="note"?"reason_required":"fields_required";
  const picked=o.subject?batchParts(t(v[o.subject])):null;
  const subject=picked?picked.lot:o.rowKeys?rowRef(row,o.rowKeys):"";
  if((o.subject||o.rowKeys)&&!subject)return "subject_required";
  if(subject&&!CODE.test(subject))return "subject_required";
  const witness=o.witness?t(v[o.witness]):"";
  if(o.witness&&!witness)return "witness_required";
  const fields:Record<string,string>={};for(const [k,x] of Object.entries(v))if(k!==o.witness&&!k.startsWith("$")&&t(x))fields[k]=t(x);
  if(picked?.itemId){fields.itemId=picked.itemId;fields.bin=picked.bin;}
  const sid=o.rowId?row[o.rowId]:undefined;
  const subjectId=typeof sid==="string"&&UUID.test(sid)?sid:null;
  if(o.rowId&&o.rowIdRequired&&!subjectId)return "select_row_first";
  return {kind,page,subjectRef:subject||null,subjectId,witnessId:witness||null,fields};
 }};
}
/** The two things a return to the supplier may leave to do. Only what the service answered is said. */
function sentBack(a:WireRow):[string,string]|null{
 const left:[string,string][]=[];
 if(a.batchHeld!==true)left.push(["The batch is not held: put it in quarantine.","Le lot n’est pas bloqué : mettez-le en quarantaine."]);
 // An older service does not send this field: then nothing is claimed.
 if(a.removalRequested===false)left.push(["A removal of this batch is already open: check its quantity under Disposal.","Une sortie de ce lot est déjà en cours : vérifiez sa quantité dans Élimination."]);
 if(a.purchaseReturnRecorded!==true)left.push(["The return still has to be recorded on the order.","Le retour doit encore être noté sur la commande."]);
 return left.length?["Saved. "+left.map(x=>x[0]).join(" "),"Enregistré. "+left.map(x=>x[1]).join(" ")]:null;
}
/** Second person signs (accept) or refuses a PENDING register form; the form id comes from the service row. */
const signForm=(accept:boolean,noteKey:string,noteNeeded:boolean):Wire=>({key:"formId",path:id=>OFFICE+"forms/"+id+"/sign",
 body:v=>noteNeeded&&!t(v[noteKey])?"reason_required":{accept,note:t(v[noteKey])||null}});
const RC_KEYS=["requestNo","purchaseRef","invoiceRef","sku","lot","unitCode","supplierId","countId"];
/** Reconciliation forms as drawn per page: preparer records, a second person signs (forms/{formId}/sign). */
for(const p of ["count-reconciliation","issued-vs-received","three-way-match","ward-consumption","controlled-register","supplier-statements","stock-and-accounts","batch-trace"])
 STOCK_WIRES[p+"/rcprep"]=reg("RECONCILIATION_PREPARE",p,{confirm:"ok",rowKeys:RC_KEYS});
for(const p of ["count-reconciliation","ward-consumption"])STOCK_WIRES[p+"/rcwhy"]=reg("RECONCILIATION_REASON",p,{need:["why"]});
for(const p of ["controlled-register","stock-and-accounts"])STOCK_WIRES[p+"/rcenter"]=reg("RECONCILIATION_ENTRY",p,{need:["v"]});
/** The total of a supplier's statement belongs to one line of the page (supplier and currency): without its lineKey the service saved a figure that no line showed. */
STOCK_WIRES["supplier-statements/rcenter"]=reg("RECONCILIATION_ENTRY","supplier-statements",{need:["v"],rowKeys:["lineKey"]});
/** Drawn adjustment reasons -> the shipped reason codes; a code of the hospital's own list (setting adjustment_reasons) is sent as it is. Found adds stock. */
const ADJ_REASON:Record<string,string>={"Damaged":"DAMAGED","Lost":"LOST","Theft":"LOST","Found":"FOUND","Data entry error":"DATA_CORRECTION","Expired":"EXPIRED_WRITE_OFF"};
const flag=(v:unknown)=>v===true||v==="true"?"1":"";
const PROFILE_KEYS=["titleFr","purchaseUnit","issueUnit","packFactor","lotTracked","expiryTracked","sterile","hazardous","assetFlag","freezeSensitive",
 "venClass","abcClass","barcode","storageCondition","defaultStore","defaultZone","defaultRack","defaultShelf","defaultBin","preferredSupplierRef",
 "leadTimeDays","safetyStock","minimumLevel"] as const;
Object.assign(STOCK_WIRES,{
 /** New adjustment = the existing maker step (M22/stores/items/{itemId}/adjustments): stock changes only when another person approves. */
 "adjustments/newadj":{key:null,path:()=>"",body:(v:Record<string,string>)=>{
  const b=batchParts(t(v.lot));if(!b.itemId)return "subject_required";
  const why=t(v.why),reason=ADJ_REASON[why]??(/^[A-Z][A-Z0-9_]{1,23}$/.test(why)?why:"");if(!reason)return "reason_required";
  const direction=v.dir==="INCREASE"||v.dir==="DECREASE"?v.dir:reason==="FOUND"?"INCREASE":"DECREASE";
  const q=t(v.q);if(!/^\d+$/.test(q)||Number(q)<1)return "fields_required";
  const narrative=join(v.note,t(v.ev)?"evidence "+t(v.ev):"");if(narrative.length<5)return "reason_required";
  return {itemPath:"M22/stores/items/"+b.itemId+"/adjustments",lot:b.lot,bin:b.bin,direction,quantity:Number(q),reasonCode:reason,narrative};}},
 /** Approve / reject = the existing checker step (adjustments/{id}/decision): approval posts the ADJUST movement in the same transaction. */
 "adjustments/adjok":{key:"adjustmentId",path:(id:string)=>"M22/stores/adjustments/"+id+"/decision",body:()=>({accept:true})},
 "adjustments/adjno":{key:"adjustmentId",path:(id:string)=>"M22/stores/adjustments/"+id+"/decision",body:(v:Record<string,string>)=>t(v.note)?{accept:false,note:t(v.note).slice(0,500)}:"reason_required"},
 /** New item (POST items): item, profile and reorder levels in one step; no stock. An item of the same name must be confirmed by the person. */
 "items/newitem":{key:null,path:()=>OFFICE+"items",body:(v:Record<string,string>)=>{
  if(!t(v.code)||!t(v.n)||!t(v.unit)||!t(v.cs))return "fields_required";
  // "5.000" units in a pack may be five or five thousand: it is asked again, not guessed. A real part, 2.5, is kept.
  const bad=unread(v,"min","rop","max","ss","lead","cost")??(/[.,]\d{3}$/.test(t(v.factor))||!Number.isFinite(Number(t(v.factor).replace(",",".")))?UNREAD+"factor":null);if(bad)return bad;
  const n=(x:string|undefined)=>{const s=t(x).replace(/\s/g,"");return s===""?null:/^\d{1,10}$/.test(s)?Number(s):NaN;};
  const min=n(v.min),rop=n(v.rop),max=n(v.max),ss=n(v.ss),lead=n(v.lead),cost=n(v.cost),pack=t(v.factor)?Number(t(v.factor).replace(",",".")):null;
  if([min,rop,max,ss,lead,cost,pack].some(x=>x!==null&&!Number.isFinite(x)))return "fields_required";
  if((min??0)>(rop??0)||(max!==null&&max<(rop??0)))return "level_order";
  const money=t(v["$currency"]).toUpperCase();if(cost!==null&&!/^[A-Z]{3}$/.test(money))return "currency_missing";
  // An amount is typed in whole currency; the service keeps minor units.
  const digits=cost===null?0:new Intl.NumberFormat("en",{style:"currency",currency:money}).resolvedOptions().maximumFractionDigits??2;
  return {sku:t(v.code).toUpperCase(),title:t(v.n),unit:t(v.unit),stockClass:t(v.cs),reorderPoint:rop,maximum:max,reorderQuantity:null,
   confirmSimilarName:checked(v.same),coldChain:checked(v.cold),controlled:checked(v.ctl),standardCostMinor:cost===null?null:cost*10**digits,currency:cost===null?null:money,
   profile:{titleFr:t(v.fr)||null,purchaseUnit:t(v.pack)||null,issueUnit:t(v.unit),packFactor:pack,lotTracked:checked(v.lots),expiryTracked:checked(v.lots),
    sterile:checked(v.sterile),hazardous:checked(v.haz),assetFlag:checked(v.asset),freezeSensitive:null,venClass:checked(v.vital)?"V":null,abcClass:null,barcode:null,
    storageCondition:t(v.cond)||null,defaultStore:null,defaultZone:null,defaultRack:null,defaultShelf:null,defaultBin:t(v.loc)||null,preferredSupplierRef:null,
    leadTimeDays:lead,safetyStock:ss,minimumLevel:min}};}},
 /** Edit item = the existing item profile (items/{itemId}/profile): every profile value is sent, unchanged ones from the row. */
 "items/edititem":{key:"itemId",path:(id:string)=>OFFICE+"items/"+id+"/profile",
  prefill:(row:WireRow)=>({n:String(row.title??""),cs:String(row.stockClass??""),fr:String(row.titleFr??""),unit:String(row.issueUnit??row.unit??""),pack:String(row.purchaseUnit??""),factor:String(row.packFactor??""),
   ss:String(row.safetyStock??""),min:String(row.minimumLevel??""),lead:String(row.leadTimeDays??""),lots:flag(row.lotTracked),sterile:flag(row.sterile),
   haz:flag(row.hazardous),asset:flag(row.assetFlag),cold:flag(row.coldChain)}),
  body:(v:Record<string,string>,row:WireRow)=>{
   const out:Record<string,unknown>={};for(const k of PROFILE_KEYS)out[k]=row[k]??null;
   const num=(x:string|undefined,key:string)=>{const n=t(x);if(n)out[key]=Number(n);};
   if(t(v.fr))out.titleFr=t(v.fr);if(t(v.unit))out.issueUnit=t(v.unit);if(t(v.pack))out.purchaseUnit=t(v.pack);
   num(v.factor,"packFactor");num(v.ss,"safetyStock");num(v.min,"minimumLevel");num(v.lead,"leadTimeDays");
   if(t(v.loc))out.defaultBin=t(v.loc);if(t(v.cond))out.storageCondition=t(v.cond);
   out.lotTracked=checked(v.lots);out.sterile=checked(v.sterile);out.hazardous=checked(v.haz);out.assetFlag=checked(v.asset);
   for(const k of ["packFactor","safetyStock","minimumLevel","leadTimeDays"])if(out[k]!==null&&out[k]!==undefined&&!Number.isFinite(Number(out[k])))return "fields_required";
   return out;}},
} satisfies Record<string,Wire>);
Object.assign(STOCK_WIRES,{
 "stock-counts/newcount":reg("COUNT_PLAN","stock-counts",{need:["kind"]}),
 /** The count itself: the quantity on the shelf for one batch and bin. The expected quantity is never shown to the person who counts. */
 "stock-counts/docount":{key:null,path:()=>"",body:(v:Record<string,string>)=>{
  const b=batchParts(t(v.lot));if(!b.itemId)return "subject_required";
  const q=t(v.q);if(!/^\d{1,9}$/.test(q))return "fields_required";
  return {itemPath:"integrations/M22/stock-counts/"+b.itemId,lot:b.lot,bin:b.bin,countedOnHand:Number(q)};}},
 "adjustments/adjclose":reg("ADJUSTMENT_ENQUIRY_CLOSE","adjustments",{need:["note"]}),
 "issue-notes/urgissue":reg("URGENT_ISSUE","issue-notes",{subject:"item",need:["q","why"]}),
 "issue-notes/regular":signForm(true,"n",true),
 "returns/newret":reg("RETURN","returns",{subject:"lot",need:["dept","q","why"]}),
 "batches-and-expiry/balchk":reg("BALANCE_CHECK","batches-and-expiry",{witness:"ph",need:["q"]}),
 /** 07-H16: both hold the batch of the open record (its lot code, always from the service): the service refuses either without it. */
 "batches-and-expiry/quar":reg("QUARANTINE","batches-and-expiry",{rowKeys:["lot"],need:["why"]}),
 "batches-and-expiry/recall":reg("BATCH_RECALL","batches-and-expiry",{rowKeys:["lot"],need:["why"]}),
 /** The service holds the batch, so nobody can issue it while it waits, and records the purchase return on the order when it finds it. */
 "batches-and-expiry/newsret":{...reg("SUPPLIER_RETURN","batches-and-expiry",{subject:"lot",need:["sup","q","why"]}),after:sentBack},
 "supplier-returns/newsret":{...reg("SUPPLIER_RETURN","supplier-returns",{subject:"lot",need:["sup","q","why"]}),after:sentBack},
 "supplier-returns/credit":reg("CREDIT_NOTE","supplier-returns",{need:["cn"]}),
 /** A failed inspection holds the batch: the quarantine step, so nobody can issue it. */
 "receiving-queue/grnno":reg("QUARANTINE","receiving-queue",{subject:"lot",need:["why"]}),
 "disposal/dspdone":reg("DESTRUCTION","disposal",{witness:"wit",need:["place"],rowId:"disposalId",rowIdRequired:true}),
 "settings/addcat":reg("CATEGORY","settings",{need:["n"]}),
 "settings/addsub":reg("SUBCATEGORY","settings",{subject:"c",need:["s"]}),
 "stores-and-bins/addstore":reg("STORE","stores-and-bins",{need:["n"]}),
 "stores-and-bins/addbin":reg("BIN","stores-and-bins",{subject:"s",need:["b"]}),
 "stores-and-bins/movebin":reg("BIN_MOVE","stores-and-bins",{subject:"bin"}),
 "stores-and-bins/keeper":reg("STORE_KEEPER","stores-and-bins",{rowKeys:["bin"],need:["keeper"]}),
 "kits/kitline":reg("KIT_LINE","kits",{rowKeys:["kitId"],need:["item","q"]}),
 "ward-par-levels/wpar":{key:null,path:()=>OFFICE+"par-levels",body:(v,row)=>{
  const unit=typeof row.unitCode==="string"?row.unitCode:"",item=typeof row.itemId==="string"?row.itemId:"";
  if(!unit||!/^[0-9a-f-]{36}$/i.test(item))return "select_row_first";
  if(!/^\d+$/.test(t(v.q)))return "fields_required";
  return {unitCode:unit,itemId:item,parQuantity:Number(t(v.q)),topupDay:typeof row.topupDay==="string"&&row.topupDay?row.topupDay:null};}},
} satisfies Record<string,Wire>);

/**
 * M21 drawn procurement forms (V980 register, POST M21/procurement/forms/..., contract medicuria-operations-m21-procurement-forms-v1.json).
 * Approvals are made by a second person (server and database), money is never edited (a new figure is a new row), reference data is
 * never deleted. Selects are read from the service (stock-form-options.ts). Amounts are whole numbers in the hospital currency's minor
 * unit, as the other stock office money forms enter them.
 */
const FORMS21="M21/procurement/forms/";
const UUID_RE=/^[0-9a-f-]{36}$/i;
const whole=(v:string|undefined):number|null=>{const x=t(v).replace(/\s/g,"");return /^\d{1,13}$/.test(x)?Number(x):null;};
const uuidOr=(v:string|undefined)=>{const x=t(v);return UUID_RE.test(x)?x:null;};
const cur=(v:Record<string,string>)=>{const c=t(v["$currency"]).toUpperCase();return /^[A-Z]{3}$/.test(c)?c:"";};
const supplierDetails=(v:Record<string,string>)=>({kind:t(v.kind)||null,categoryId:uuidOr(v.scat),contact:t(v.contact)||null,phone:t(v.tel)||null,
 email:t(v.email)||null,address:t(v.address)||null,taxNumber:t(v.niu)||null});
/** Drawn document choice -> V021 document register kind. */
const DOC_KIND:Record<string,string>={"Business registration":"REGISTRATION","Tax clearance":"TAX_CERTIFICATE","Product authorisation":"LICENCE","Quality certificate":"QUALITY_CERTIFICATE"};
/** Drawn forms the generator lists as page forms but the drawing opens from one record (batch, supplier, comparison): shown on the record. */
export const RECORD_FORMS:ReadonlySet<string>=new Set(["batches-and-expiry/quar","suppliers/supdoc","suppliers/rcenter","supplier-statements/rcenter","quotations/addq"]);
/** A match that does not open the payment says who must match next. An older service does not send the field: then nothing is claimed. */
function matched(a:WireRow):[string,string]|null{
 return a.paymentMayFollow===false?["Saved. You asked for these goods or recorded the invoice, so it cannot be paid yet: another person must also match it on the purchase record.",
  "Enregistré. Vous avez demandé ces articles ou saisi la facture, elle ne peut donc pas encore être payée : une autre personne doit aussi la rapprocher sur la fiche de l’achat."]:null;
}
Object.assign(STOCK_WIRES,{
 "suppliers/newsup":{key:null,path:()=>FORMS21+"suppliers",body:v=>t(v.n)?{name:t(v.n),...supplierDetails(v),registrationValidUntil:t(v.docs)||null}:"fields_required"},
 /** The same form for a supplier already in the list without a registration (loaded from an earlier list): it keeps its name and its record. */
 "suppliers/listedsup":{key:"supplierId",path:id=>FORMS21+"suppliers/"+id+"/registration",prefill:(row:WireRow)=>({tel:String(row.phone??""),email:String(row.email??"")}),
  body:v=>({...supplierDetails(v),registrationValidUntil:t(v.docs)||null})},
 "suppliers/supedit":{key:"supplierId",path:id=>FORMS21+"suppliers/"+id+"/edit",body:v=>{const d=supplierDetails(v);
  return Object.values(d).some(x=>x!==null)?d:"fields_required";}},
 "suppliers/supdoc":{key:"supplierId",path:()=>"M21/procurement/office/supplier-documents",body:(v,row)=>{
  // A drawn paper has its own register kind; any other choice is a code of the hospital's list (supplier_document_kinds).
  const d=t(v.d),kind=DOC_KIND[d]??(/^[A-Z][A-Z0-9_]{1,23}$/.test(d)?d:""),until=t(v.x);if(!kind||!/^\d{4}-\d{2}-\d{2}$/.test(until))return "fields_required";
  return {supplierRef:String(row.supplierId),kind,title:DOC_KIND[d]?d:t(v["$label:d"])||d,documentRef:kind+"-"+until,validUntil:until};}},
 "suppliers/rcenter":{key:"supplierId",path:id=>FORMS21+"suppliers/"+id+"/statement-totals",body:v=>{const n=whole(v.v),c=cur(v);
  return n===null?"fields_required":c?{totalMinor:n,currency:c}:"currency_missing";}},
 "suppliers/supapp":{key:"supplierId",path:id=>FORMS21+"suppliers/"+id+"/approve",body:v=>checked(v.ok)?{checked:true}:"confirm_required"},
 "suppliers/supok":{key:"supplierId",path:id=>FORMS21+"suppliers/"+id+"/change-decision",body:v=>({accept:true,note:t(v.note)||null})},
 "suppliers/supno":{key:"supplierId",path:id=>FORMS21+"suppliers/"+id+"/change-decision",body:v=>t(v.note)?{accept:false,note:t(v.note)}:"reason_required"},
 "supplier-categories/scedit":{key:"categoryId",path:id=>FORMS21+"supplier-categories/"+id+"/edit",
  // Coverage is kept by its category name (the picked option's label), never the list's internal id.
  body:v=>{const covers=t(v["$label:covers"])||null;if(t(v.covers)&&!covers)return "fields_required";
   return t(v.n)||covers?{name:t(v.n)||null,covers}:"fields_required";}},
 "contracts/ctext":{key:"contractId",path:id=>FORMS21+"contracts/"+id+"/extend",body:v=>!/^\d{4}-\d{2}-\d{2}$/.test(t(v.to))?"fields_required"
  :t(v.why)?{newEnd:t(v.to),reason:t(v.why)}:"reason_required"},
 "contracts/ctend":{key:"contractId",path:id=>FORMS21+"contracts/"+id+"/end",body:v=>t(v.why)?{reason:t(v.why)}:"reason_required"},
 "invoice-matching/match":{key:"itemId",path:id=>FORMS21+"orders/"+id+"/match",body:v=>({note:t(v.note)||null}),after:matched},
 "quotations/addq":{key:"itemId",path:id=>FORMS21+"requisitions/"+id+"/quotations",body:v=>{
  const sup=uuidOr(v.sup),total=whole(v.total),days=whole(v.days),c=cur(v);
  if(!checked(v.coi))return "confirm_required";
  if(!sup||total===null||days===null)return "fields_required";
  return c?{supplierId:sup,totalMinor:total,currency:c,deliveryDays:days,noInterest:true}:"currency_missing";}},
 "quotations/choose":{key:"itemId",alsoNeeds:["supplierId"],path:id=>FORMS21+"requisitions/"+id+"/choice",body:(v,row)=>{
  if(!t(v.why))return "reason_required";const tax=t(v.tax);if(tax&&!/^\d{1,3}$/.test(tax))return "fields_required";
  return {supplierId:String(row.supplierId),reason:t(v.why),paymentTerms:t(v.terms)||null,taxPercent:tax?Number(tax):null};}},
 "purchase-orders/pook":{key:"itemId",path:id=>FORMS21+"orders/"+id+"/decision",body:v=>({accept:true,note:t(v.note)||null})},
 "purchase-orders/pono":{key:"itemId",path:id=>FORMS21+"orders/"+id+"/decision",body:v=>t(v.note)?{accept:false,note:t(v.note)}:"reason_required"},
 "purchase-orders/pocancel":{key:"itemId",path:id=>FORMS21+"orders/"+id+"/cancel",body:v=>t(v.note)?{reason:t(v.note)}:"reason_required"},
 "purchase-requisitions/newpr":{key:null,path:()=>FORMS21+"requisitions",
  // From an item that runs low: the item, the packs the service suggests, the recorded price of a pack and the plain reason. All can be changed.
  prefill:row=>row.reorderPoint===undefined?{}:{item:String(row.itemId??""),...(Number(row.suggestedPacks)>0?{packs:String(row.suggestedPacks)}:{}),
   ...(Number(row.suggestedPacks)>0&&row.suggestedValueMinor!=null?{price:String(Math.round(Number(row.suggestedValueMinor)/Number(row.suggestedPacks)))}:{}),why:String(row.reorderWhy??"")},
  after:a=>a.status==="DRAFT"?["Saved as a draft. Send it for approval from Purchase requisitions.","Enregistrée comme brouillon. Envoyez-la pour approbation depuis Demandes d’achat."]:null,
  body:v=>{
  // Lines added in the form (item3, packs3, price3 and so on): as many as the person added, the service takes fifty in all.
  const added:number[]=[];for(let i=3;i<=REQUISITION_LINES&&("item"+i in v||"packs"+i in v||"price"+i in v);i++)added.push(i);
  const bad=unread(v,"packs","price","packs2","price2",...added.flatMap(i=>["packs"+i,"price"+i]));if(bad)return bad;
  const item=uuidOr(v.item),packs=whole(v.packs),price=whole(v.price),c=cur(v);
  if(!item||!packs||price===null)return "fields_required";
  // Every line after the first: left wholly empty it is not sent; begun, it needs its item, its packs and its price.
  const rest:{stockItemId:string;packs:number;pricePerPackMinor:number}[]=[];
  for(const i of [2,...added]){
   const id=uuidOr(v["item"+i]),n=whole(v["packs"+i]),p=whole(v["price"+i]);
   if(!id&&!t(v["packs"+i])&&!t(v["price"+i]))continue;
   if(!id||!n||p===null)return "fields_required";
   rest.push({stockItemId:id,packs:n,pricePerPackMinor:p});
  }
  // The service refuses an item written on two lines (invalid_lines): said here, before anything is sent.
  if(new Set([item,...rest.map(x=>x.stockItemId)]).size!==rest.length+1)return "item_on_two_lines";
  if(!t(v.why))return "reason_required";
  if(!c)return "currency_missing";
  const second=rest[0]??null,more=rest.slice(1);
  return {stockItemId:item,packs,pricePerPackMinor:price,stockItemId2:second?second.stockItemId:null,packs2:second?second.packs:null,pricePerPack2Minor:second?second.pricePerPackMinor:null,
   ...(more.length?{moreLines:more}:{}),reason:t(v.why),currency:c,...(t(v.centre)?{costCentre:t(v.centre)}:{})};}},
} satisfies Record<string,Wire>);

/** The right the service asks for each of these forms: who is known not to hold it is not offered the button (the service still decides). */
/**
 * Three questions asked like a right but answered by the hospital's pick of jobs (control panel: M22 stock_decision_approvers and
 * stock_month_approvers, M21 stock_requisition_jobs), through the stores service (stock-who-may.ts): decide in the stores, close and sign
 * the month, raise a purchase requisition.
 */
export const DECIDES="stock:decides",CLOSES_MONTH="stock:month",RAISES="stock:raises";
export const FORM_RIGHT:Record<string,string>={"purchase-requisitions/newpr":RAISES,"purchase-requisitions/prok":"m21:approve","purchase-requisitions/prno":"m21:approve",
 "purchase-orders/pook":"m21:approve","purchase-orders/pono":"m21:approve","purchase-orders/pocancel":"m21:order","quotations/addq":"m21:create","quotations/choose":"m21:order",
 "suppliers/newsup":"m21:create","suppliers/listedsup":"m21:create","suppliers/supedit":"m21:create","suppliers/supapp":"m21:qualify","suppliers/supok":"m21:qualify","suppliers/supno":"m21:qualify",
 "suppliers/supdoc":"m21:qualify","suppliers/rcenter":"m21:match",
 "contracts/ctext":"m21:configure","contracts/ctend":"m21:configure","invoice-matching/match":"m21:match","stock-counts/countok":DECIDES,"adjustments/adjok":DECIDES,"adjustments/adjno":DECIDES};

/** A return to the supplier changes the stock record (m22:adjust), which the storekeeper does not hold. */
export const RETURN_RIGHT="m22:adjust";
export const isSupplierReturn=(page:string,formId:string)=>formId==="newsret"&&(page==="supplier-returns"||page==="batches-and-expiry");
/** The batch of the open record, as the batch list writes it; empty when the record is not a batch in a bin. */
const batchOf=(row:WireRow):Record<string,string>=>UUID_RE.test(String(row.itemId??""))&&typeof row.bin==="string"&&row.bin&&typeof row.lot==="string"&&row.lot?{lot:row.itemId+"|"+row.bin+"|"+row.lot}:{};
/**
 * The same form for a person without that right: it asks for a disposal "Return to supplier", which their job may do. The service holds the batch;
 * other people approve it and take it out of the stock.
 */
const RETURN_REQUEST:Wire={key:null,path:()=>OFFICE+"disposals",prefill:batchOf,body:v=>{
  const b=batchParts(t(v.lot)),q=t(v.q),why=t(v.why).replace(/\s+/g," ");
  if(!b.itemId)return "subject_required";
  if(!/^[1-9]\d{0,8}$/.test(q)||!t(v.sup))return "fields_required";
  // The request has no field for the supplier: its name stands in the reason, where the person who approves reads it.
  const name=t(v["$label:sup"]),kind=t(v["$label:reasonCode"]),reason=((name?name+": ":"")+(kind?kind+", ":"")+why).slice(0,500);
  // The register of disposals asks for a reason of five letters or more.
  if(!why||reason.length<5)return "reason_required";
  return {itemId:b.itemId,lot:b.lot,bin:b.bin,quantity:Number(q),method:"RETURN_TO_SUPPLIER",reason};},
 after:a=>a.batchHeld===true
  ?["Asked for, and the batch is held. It is then approved under Disposal. The return still has to be recorded on the order.","Demande enregistrée, et le lot est bloqué. Elle est ensuite approuvée dans Élimination. Le retour doit encore être noté sur la commande."]
  :["Asked for, but the batch is not held: put it in quarantine. The request is then approved under Disposal.","Demande enregistrée, mais le lot n’est pas bloqué : mettez-le en quarantaine. La demande est ensuite approuvée dans Élimination."]};
/** The step behind a drawn form for this person. While the rights are not known the usual step stands, and the service decides. */
export function wireForPerson(page:string,formId:string,mayReturn:boolean|null):Wire|undefined{
 const w=wireFor(page,formId);
 return w&&isSupplierReturn(page,formId)?mayReturn===false?RETURN_REQUEST:{...w,prefill:batchOf}:w;
}

type Drawn={k:string;en:string;fr:string;type:string;source?:string};
const BATCH:Drawn={k:"lot",en:"Batch and bin",fr:"Lot et casier",type:"select",source:"batches"};
const SENT_BACK:[string,string]=["The whole batch is held at once: nobody can issue it. The removal of this quantity from the stock is asked for at the same time, under Disposal: it is approved there, and the stock is lowered when it is completed there, once the goods have left.",
 "Tout le lot est bloqué aussitôt : personne ne peut le sortir. La sortie de cette quantité du stock est demandée en même temps, dans Élimination : elle y est approuvée, et le stock diminue quand elle y est terminée, une fois la marchandise partie."];
const KEPT:[string,string]=["This is kept as a note only: it changes no stock, kit, return or adjustment.","Ceci est gardé en note seulement : aucun stock, kit, retour ni ajustement ne change."];
/** The hospital's own list of reasons (return_reasons). Left empty, the return is kept under "Other". */
const RETURN_REASON:Drawn={k:"reasonCode",en:"Type of reason",fr:"Type de motif",type:"select",source:"return-reasons"};
/** What a form needs to do its work and the drawing leaves out. "replace" stands for the drawn fields, "first" goes before them, "last" after them;
 *  "lists" fills a drawn choice from a list of the hospital. */
export const FORM_FIELDS:Record<string,{replace?:Drawn[];first?:Drawn[];last?:Drawn[];lists?:Record<string,string>;/** What the form does and does not do to the stock [EN, FR]. */note?:[string,string]}>={
 "stock-counts/docount":{replace:[BATCH,{k:"q",en:"Quantity counted",fr:"Quantité comptée",type:"number"}]},
 "receiving-queue/grnno":{first:[BATCH]},
 // The name and the category are corrected by their own step of the service (items/{itemId}/identity); the code never changes.
 "items/edititem":{note:["The code of an item never changes. A corrected name or category is saved first, then the other values.","Le code d’un article ne change jamais. Un nom ou une catégorie corrigés sont enregistrés d’abord, puis les autres valeurs."]},
 "stores-and-bins/movebin":{note:KEPT},"kits/kitline":{note:KEPT},"supplier-returns/credit":{note:KEPT},"adjustments/adjclose":{note:KEPT},
 "transfers/accept":{note:["The stock goes to the bin planned by the sender. Another bin chosen here is kept as a note: move the stock afterwards.","Le stock va dans le casier prévu par l’expéditeur. Un autre casier choisi ici reste en note : déplacez le stock ensuite."]},
 "returns/newret":{first:[{k:"dept",en:"Returned by (department)",fr:"Rendu par (département)",type:"select",source:"departments"}],
  note:["This records the return. The stock does not change until the store receives it on this page.","Ceci enregistre le retour. Le stock ne change pas avant sa réception par le magasin sur cette page."]},
 "supplier-returns/newsret":{last:[RETURN_REASON],note:SENT_BACK},"batches-and-expiry/newsret":{last:[RETURN_REASON],note:SENT_BACK},
 "suppliers/supdoc":{lists:{d:"document-kinds"}},
};
export function wireFor(page:string,formId:string):Wire|undefined{return STOCK_WIRES[page+"/"+formId];}

/** Record id the wire needs, or null when the open record has none (the form then stays Not connected). */
export function wireId(w:Wire,row:WireRow|undefined):string|null{
 if(w.key===null)return "";
 const isId=(x:unknown)=>typeof x==="string"&&/^[0-9a-f-]{36}$/i.test(x);
 if(w.alsoNeeds?.some(k=>!isId(row?.[k])))return null;
 const v=row?.[w.key];return isId(v)?v as string:null;
}

/** The request to send: path and body, or a refusal key. version is the item's version for a transition. */
export function wireRequest(w:Wire,id:string,v:Record<string,string>,row:WireRow,commandId:string,version?:number):{path:string;body:Record<string,unknown>}|string{
 const b=w.body(v,row);if(typeof b==="string")return b;
 if(w.transition){
  if(!version||version<1)return "invalid_transition";
  return {path:w.path(id),body:{action:w.transition,expectedVersion:version,fields:b,commandId}};
 }
 if(typeof b.itemPath==="string"){const {itemPath,...rest}=b;return {path:itemPath,body:{...rest,commandId}};}
 return {path:w.path(id),body:{...b,commandId}};
}
