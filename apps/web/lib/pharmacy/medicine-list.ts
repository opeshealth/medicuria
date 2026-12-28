/**
 * The hospital's medicines as one list: every entry in force with its stock, nearest expiry, expired quantity, state and selling price, for the
 * Drug Information page, its print and its export. Pure, so it is unit tested. Nothing is made up: a missing value is a dash on paper and empty in
 * the file. Quantities of different units are never added together, and stock that names no listed medicine keeps a line of its own.
 */
import {batchCodes,medicineKey} from "./medicine-codes.mjs";
import {controlOf,type Control} from "./medicine-control.mjs";
import {quantityWords} from "./quantity-words.mjs";

type Row=Record<string,unknown>;
export type Amount={text:string;amount:string;currency:string};
export type Entry={id:string;code:string;name:string;form:string};
export type MedicineState="OK"|"Low"|"Expiring"|"Expired"|"Out of stock";
export type MedicineRow=Entry&{/** What opens the medicine's page: its code, or its entry id when two medicines share the code. */ref:string;generic:string;strength:string;medicineClass:string;
 /** Per unit, in the order first met. */units:string[];available:Record<string,number>;total:Record<string,number>;expired:Record<string,number>;
 nearest:string;reorder:string;low:boolean;expiring:boolean;state:MedicineState;price:Amount|null;listed:boolean;/** Boxes on the shelf, and every one of them expired. */expiredOnly:boolean;/** The hospital's classification; null while the rules are not read, and for stock of no listed medicine. */control:Control|null};

const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const up=(v:unknown)=>s(v).toUpperCase();
const n=(v:unknown)=>{const x=Number(s(v)||"0");return Number.isFinite(x)?x:0;};
const round=(x:number)=>Math.round(x*1e4)/1e4;
const any=(q:Record<string,number>)=>Object.values(q).some(x=>x>0);
/** The drawing's own split of a listed name ("Amoxicillin 500mg"): what stands before the first number, and the rest. */
export const genericOf=(name:string)=>name.replace(/ \d.*$/,"");
const strengthIn=(name:string)=>/ (\d.*)$/.exec(name)?.[1]??"";

/**
 * Joins the medicine list, its batches, references and prices into one row per medicine. Amounts stay apart by unit and are never
 * converted. A batch is expired on its expiry day.
 */
export function medicineRows({entries,batches,references,prices,today,expiresSoon,nameOf,rules=null}:{entries:Entry[];batches:Row[];/** The approved reference of a medicine: strength, class, reorder level. */references:Row[];
 prices:Map<string,Amount>|null;/** YYYY-MM-DD at the hospital. */today:string;/** The pharmacy's rule for a day that is near. */expiresSoon:(day:string)=>boolean;/** The words for a batch whose medicine is not on the list. */nameOf:(code:string)=>string;/** The PRODUCT_CONTROL rules; null when they are not read. */rules?:Row[]|null}):MedicineRow[]{
 const times=new Map<string,number>();for(const e of entries)if(e.code)times.set(up(e.code),(times.get(up(e.code))??0)+1);
 // A code two medicines share names neither of them for certain: only the entry id does.
 const own=(e:Entry)=>[up(e.id),...(e.code&&times.get(up(e.code))===1?[up(e.code)]:[])];
 const owner=new Map<string,string>();for(const e of entries)for(const k of own(e))owner.set(k,up(e.id));
 const held=new Map<string,Row[]>(),loose=new Map<string,Row[]>();
 const put=(m:Map<string,Row[]>,k:string,b:Row)=>{const l=m.get(k);if(l)l.push(b);else m.set(k,[b]);};
 for(const b of batches){const k=batchCodes(b).map((c:string)=>owner.get(c)).find(Boolean);if(k)put(held,k,b);else put(loose,medicineKey(b),b);}
 const refs=new Map<string,Row>();for(const r of references){const k=owner.get(up(r.productCode));if(k)refs.set(k,r);}
 const line=(e:Entry,mine:Row[],ref:Row|undefined,listed:boolean):MedicineRow=>{
  const available:Record<string,number>={},total:Record<string,number>={},expired:Record<string,number>={},units:string[]=[];let good=false,nearest="",level=s(ref?.reorderLevel);
  for(const b of mine){
   const u=s(b.unit),day=s(b.expiryDate).slice(0,10),past=day!==""&&day<=today,hand=n(b.onHand);
   if(!units.includes(u)){units.push(u);available[u]=total[u]=expired[u]=0;}
   total[u]=round(total[u]+hand);
   if(!past&&hand>0)good=true;
   if(past)expired[u]=round(expired[u]+hand);
   // Usable as the pharmacy service counts it: an active batch, not expired, without what is reserved.
   else if(up(b.status)==="ACTIVE")available[u]=round(available[u]+hand-n(b.reserved));
   if(!past&&hand>0&&day&&(!nearest||day<nearest))nearest=day;
   if(!level)level=s(b.reorderLevel);
  }
  // At or below the approved level, unit by unit, as the pharmacy's own low stock list; a medicine without a level is not judged.
  const low=level!==""&&(units.length?units.some(u=>available[u]<=n(level)):true),expiring=nearest!==""&&expiresSoon(nearest);
  const state:MedicineState=!any(available)?(any(expired)?"Expired":"Out of stock"):low?"Low":expiring?"Expiring":"OK";
  const code=up(e.code),price=prices?.get(up(e.id))??(listed&&times.get(code)===1?prices?.get(code):undefined)??null;
  return {...e,ref:e.code&&times.get(code)===1?e.code:e.id,generic:genericOf(e.name),strength:s(ref?.strength)||strengthIn(e.name),medicineClass:s(ref?.medicineClass),units,available,total,expired,nearest,reorder:level,low,expiring,state,price,listed,expiredOnly:any(expired)&&!good,control:listed&&rules?controlOf(rules,e,(times.get(code)??0)>1):null};
 };
 const rows=entries.map(e=>line(e,held.get(up(e.id))??[],refs.get(up(e.id)),true));
 for(const mine of loose.values()){const code=s(mine[0].productCode);rows.push(line({id:code,code,name:nameOf(code),form:""},mine,undefined,false));}
 return rows.sort((a,b)=>a.name.localeCompare(b.name));
}

/**
 * Medicines with an approved reorder level that the pharmacy never received: no batch at all, the rule of the pharmacy home (neverHeld). Code is what
 * opens the medicine; names are the codes a prescription may carry for it.
 */
export type NeverReceived={code:string;names:string[]};
export const neverReceived=(entries:Omit<Entry,"form">[],batches:Row[],references:Row[],today:string):NeverReceived[]=>
 medicineRows({entries:entries.map(e=>({...e,form:""})),batches,references,prices:null,today,expiresSoon:()=>false,nameOf:c=>c})
  .filter(m=>m.listed&&m.low&&m.units.length===0).map(m=>({code:m.ref,names:[up(m.id),up(m.ref)]}));

/** "12 box + 30 tablet": each unit on its own; "0" when there is none. With a language the unit is a word ("37 units"), not its code. */
export function quantityText(q:Record<string,number>,withUnit=true,lang?:"en"|"fr"):string{
 const some=Object.entries(q).filter(([,x])=>x!==0);
 return some.length?some.map(([u,x])=>!withUnit||!u?String(x):lang?quantityWords(x,u,lang):x+" "+u).join(" + "):"0";
}

export const MEDICINE_PICKS=["all","found","stock","expiry","expiredOnly","reorder","controlled","unclassified"] as const;
export type MedicinePick=(typeof MEDICINE_PICKS)[number];
export const inPick=(r:MedicineRow,pick:Exclude<MedicinePick,"found">)=>pick==="all"||(pick==="stock"?any(r.available):pick==="expiry"?any(r.expired)||r.expiring:pick==="expiredOnly"?r.expiredOnly:pick==="controlled"?r.control?.state==="controlled":pick==="unclassified"?r.control?.state==="none":r.low);

const plain=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** The words a medicine is found by; accents do not matter. */
export const searchText=(r:MedicineRow)=>plain([r.name,r.code,r.form,r.medicineClass,r.strength].join(" "));

const HEAD={
 en:{code:"Code",name:"Medicine",generic:"Generic name",strength:"Strength",form:"Form and pack",cls:"Class",unit:"Unit",price:"Price",currency:"Currency",available:"Available",total:"Total on hand",nearest:"Nearest expiry",expired:"Expired quantity",reorder:"Reorder level",state:"State"},
 fr:{code:"Code",name:"Médicament",generic:"Nom générique",strength:"Dosage",form:"Forme et conditionnement",cls:"Classe",unit:"Unité",price:"Prix",currency:"Devise",available:"Disponible",total:"Total en stock",nearest:"Péremption la plus proche",expired:"Quantité périmée",reorder:"Seuil de réappro",state:"État"},
};
/** The printed list or the exported file. The file gives the generic name and the strength in columns of their own; on paper they are in the medicine's name. */
export function medicineTable({rows,priced,file=false,lang,word,form,day}:{rows:MedicineRow[];priced:boolean;file?:boolean;lang:"en"|"fr";word:(state:MedicineState)=>string;form:(raw:string)=>string;day:(iso:string)=>string}):{head:string[];rows:string[][]}{
 const h=HEAD[lang],none=file?"":"—",or=(v:string)=>v||none;
 // One unit: a plain number the reader can add up; several units: each with its name.
 const amount=(r:MedicineRow,q:Record<string,number>)=>quantityText(q,r.units.length>1,lang);
 return {head:[h.code,h.name,...(file?[h.generic,h.strength]:[]),h.form,h.cls,h.unit,...(priced?(file?[h.price,h.currency]:[h.price]):[]),h.available,h.total,h.nearest,h.expired,h.reorder,h.state],
  rows:rows.map(r=>[or(r.code),r.name+(!file&&r.strength&&!plain(r.name).includes(plain(r.strength))?" "+r.strength:""),...(file?[or(r.generic),or(r.strength)]:[]),or(form(r.form)),or(r.medicineClass),or(r.units.filter(Boolean).join(", ")),
   ...(priced?(file?[r.price?.amount??"",r.price?.currency??""]:[r.price?.text??none]):[]),amount(r,r.available),amount(r,r.total),r.nearest?(file?r.nearest:day(r.nearest)):none,amount(r,r.expired),or(r.reorder),word(r.state)])};
}

export type MedicinePrice={productCode:string;amountMinor:number;currency:string;chargeCode?:string};
/** The selling price of each medicine from billing (GET medicine-prices, prices in force): the product code is the medicine's code or entry id. The latest price comes first. */
export function dispensePrices(items:MedicinePrice[],money:(minor:number,currency:string)=>Amount):Map<string,Amount>{
 const out=new Map<string,Amount>();
 for(const p of items)if(p.productCode&&!out.has(up(p.productCode)))out.set(up(p.productCode),money(p.amountMinor,s(p.currency).trim()));
 return out;
}

/**
 * What the batches on hand are worth at the hospital's selling prices, for the expiry list. A price is per pack as listed (unit UNIT), so stock kept in
 * another unit (tablets of a box) gets no value: it is counted as unpriced and never guessed. Currencies are never added together.
 */
export function stockValue(batches:{batchId:string;productCode:string;unit:string;onHand:string}[],items:MedicinePrice[],same:(code:string)=>string):{of:Map<string,{minor:number;currency:string}>;total:Map<string,number>;unpriced:number}{
 const prices=new Map<string,MedicinePrice>();
 for(const p of items){const k=p.productCode?same(p.productCode):"";if(k&&!prices.has(k))prices.set(k,p);}
 const of=new Map<string,{minor:number;currency:string}>(),total=new Map<string,number>();let unpriced=0;
 for(const b of batches){
  const p=up(b.unit)==="UNIT"?prices.get(same(b.productCode)):undefined,n=Number(b.onHand);
  if(!p||!Number.isFinite(n)){unpriced++;continue;}
  const minor=Math.round(n*p.amountMinor),currency=s(p.currency).trim();
  of.set(b.batchId,{minor,currency});total.set(currency,(total.get(currency)??0)+minor);
 }
 return {of,total,unpriced};
}
