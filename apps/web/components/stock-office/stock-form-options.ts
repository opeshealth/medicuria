/**
 * Lists the drawn stock-office selects read from the service ("select@<source>" in stock-forms-generated.ts).
 * Every option comes from an M21/M22 read in this facility: a reference is picked, never typed. Lists are read to their last page (stock-lists.ts).
 * Staff labels are replaced by names from the HR staff directory where the viewer may read it (StockDrawnForms).
 */
export type Opt=[string,string];
type Row=Record<string,unknown>;
const OFFICE="M22/stores/office/";
const BUY="M21/procurement/office/";
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const fieldsOf=(r:Row):Row=>{try{const f=typeof r.fields==="string"?JSON.parse(r.fields):r.fields;return f&&typeof f==="object"?f as Row:{};}catch{return {};}};

/** A record without a name says so: a piece of its internal number tells nobody anything. */
const unnamed=(fr?:boolean)=>fr?"Nom non renseigné":"Name not recorded";
/** source -> service path and option mapper (value, label). */
export const OPTION_SOURCES:Record<string,{path:string;map:(r:Row,fr?:boolean)=>Opt|null}>={
 items:{path:OFFICE+"items-overview?limit=200",map:r=>s(r.itemId)?[s(r.itemId),[s(r.sku),s(r.title)].filter(Boolean).join(" — ")]:null},
 /** Value "itemId|bin|lot": the item, bin and lot of the picked batch reach the stock step (stock-form-wiring batchParts). */
 batches:{path:OFFICE+"batch-reconciliation?limit=200",map:r=>s(r.lot)&&s(r.itemId)&&s(r.bin)?[s(r.itemId)+"|"+s(r.bin)+"|"+s(r.lot),[s(r.sku),s(r.lot),s(r.bin),s(r.expiryDate)].filter(Boolean).join(" · ")]:null},
 departments:{path:OFFICE+"forms/departments",map:(r,fr)=>s(r.unitCode)?[s(r.unitCode),s(fr?r.fr:r.en)||s(r.en)||s(r.unitCode)]:null},
 bins:{path:OFFICE+"stores-bins?limit=200",map:r=>s(r.bin)?[s(r.bin),s(r.bin)]:null},
 staff:{path:OFFICE+"forms/staff-options",map:(r,fr)=>s(r.actorId)?[s(r.actorId),s(r.label)||unnamed(fr)]:null},
 stores:{path:OFFICE+"forms?kind=STORE&limit=100",map:r=>{const n=s(fieldsOf(r).n);return s(r.formId)&&n?[s(r.formId),n]:null;}},
 categories:{path:OFFICE+"forms?kind=CATEGORY&limit=100",map:r=>{const n=s(fieldsOf(r).n);return s(r.formId)&&n?[s(r.formId),n]:null;}},
 kits:{path:OFFICE+"kits?limit=100",map:(r,fr)=>s(r.kitId)?[s(r.kitId),s(fr?r.nameFr:r.nameEn)||s(r.nameEn)||s(r.name)||unnamed(fr)]:null},
 counts:{path:OFFICE+"counts?limit=200",map:r=>s(r.countId)?[s(r.countId),[s(r.sku),s(r.lot),s(r.bin)].filter(Boolean).join(" · ")]:null},
 suppliers:{path:BUY+"suppliers?limit=100",map:(r,fr)=>s(r.supplierId)?[s(r.supplierId),s(r.title)||unnamed(fr)]:null},
 orders:{path:BUY+"orders?limit=100",map:(r,fr)=>{const id=s(r.orderId)||s(r.itemId);return id?[id,s(r.purchaseRef)||s(r.title)||unnamed(fr)]:null;}},
 "supplier-categories":{path:BUY+"supplier-categories?limit=100",map:(r,fr)=>s(r.categoryId)?[s(r.categoryId),s(fr?r.nameFr:r.nameEn)||s(r.nameEn)]:null},
};

/** The papers of a supplier as drawn, by their word on the page, and the register kind each is kept under (stock-form-wiring DOC_KIND). */
const DRAWN_PAPERS:[string,string,string][]=[["Business registration","Registre du commerce","REGISTRATION"],["Tax clearance","Attestation de non-redevance","TAX"],
 ["Product authorisation","Autorisation de mise sur le marché","QUALIFICATION"],["Quality certificate","Certificat qualité","QUALIFICATION"]];
/** Lists the hospital keeps in its control panel (M21 facility settings): the setting behind each. */
export const SETTING_SOURCES:Record<string,string>={"return-reasons":"return_reasons","document-kinds":"supplier_document_kinds"};
/** The choices of such a list, or null when it could not be read: the form then keeps its drawn choices. A drawn paper is offered while its kind is in the list. */
export function settingOptions(source:string,settings:unknown,fr=false):Opt[]|null{
 const found=Array.isArray(settings)?settings.find(x=>x&&typeof x==="object"&&(x as Row).key===SETTING_SOURCES[source]) as Row|undefined:undefined;
 if(!Array.isArray(found?.value))return null;
 const list=(found.value as Row[]).filter(x=>x&&s(x.code)).map(x=>[s(x.code),s(fr?x.fr:x.en)||s(x.en)||s(x.code)] as Opt);
 if(source!=="document-kinds")return list;
 const drawn=DRAWN_PAPERS.filter(p=>list.some(x=>x[0]===p[2]));
 return [...drawn.map(p=>[p[0],fr?p[1]:p[0]] as Opt),...list.filter(x=>!drawn.some(p=>p[2]===x[0]))];
}

/** Unique options from rows, first label wins. */
export function toOptions(source:string,rows:unknown,withRetired=false,/** Names in French where the record has them. */fr=false):Opt[]{
 const src=OPTION_SOURCES[source];if(!src||!Array.isArray(rows))return [];
 const seen=new Set<string>();const out:Opt[]=[];
 for(const r of rows){if(!r||typeof r!=="object")continue;
  // Something out of use is not offered for new work; the service refuses it as well.
  if(!withRetired&&((r as Row).retired===true||(r as Row).storeRetired===true))continue;
  const o=src.map(r as Row,fr);if(o&&!seen.has(o[0])){seen.add(o[0]);out.push(o);}}
 return out;
}
