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

/** source -> service path and option mapper (value, label). */
export const OPTION_SOURCES:Record<string,{path:string;map:(r:Row,fr?:boolean)=>Opt|null}>={
 items:{path:OFFICE+"items-overview?limit=200",map:r=>s(r.itemId)?[s(r.itemId),[s(r.sku),s(r.title)].filter(Boolean).join(" — ")]:null},
 /** Value "itemId|bin|lot": the item, bin and lot of the picked batch reach the stock step (stock-form-wiring batchParts). */
 batches:{path:OFFICE+"batch-reconciliation?limit=200",map:r=>s(r.lot)&&s(r.itemId)&&s(r.bin)?[s(r.itemId)+"|"+s(r.bin)+"|"+s(r.lot),[s(r.sku),s(r.lot),s(r.bin),s(r.expiryDate)].filter(Boolean).join(" · ")]:null},
 departments:{path:OFFICE+"forms/departments",map:(r,fr)=>s(r.unitCode)?[s(r.unitCode),s(fr?r.fr:r.en)||s(r.en)||s(r.unitCode)]:null},
 bins:{path:OFFICE+"stores-bins?limit=200",map:r=>s(r.bin)?[s(r.bin),s(r.bin)]:null},
 staff:{path:OFFICE+"forms/staff-options",map:r=>s(r.actorId)?[s(r.actorId),s(r.label)||s(r.actorId).slice(0,8)]:null},
 stores:{path:OFFICE+"forms?kind=STORE&limit=100",map:r=>{const n=s(fieldsOf(r).n);return s(r.formId)&&n?[s(r.formId),n]:null;}},
 categories:{path:OFFICE+"forms?kind=CATEGORY&limit=100",map:r=>{const n=s(fieldsOf(r).n);return s(r.formId)&&n?[s(r.formId),n]:null;}},
 kits:{path:OFFICE+"kits?limit=100",map:(r,fr)=>s(r.kitId)?[s(r.kitId),s(fr?r.nameFr:r.nameEn)||s(r.nameEn)||s(r.name)||s(r.kitId).slice(0,8)]:null},
 counts:{path:OFFICE+"counts?limit=200",map:r=>s(r.countId)?[s(r.countId),[s(r.sku),s(r.lot),s(r.bin)].filter(Boolean).join(" · ")]:null},
 suppliers:{path:BUY+"suppliers?limit=100",map:r=>s(r.supplierId)?[s(r.supplierId),s(r.title)||s(r.supplierId).slice(0,8)]:null},
 orders:{path:BUY+"orders?limit=100",map:r=>{const id=s(r.orderId)||s(r.itemId);return id?[id,s(r.purchaseRef)||s(r.title)||id.slice(0,8)]:null;}},
 "supplier-categories":{path:BUY+"supplier-categories?limit=100",map:(r,fr)=>s(r.categoryId)?[s(r.categoryId),s(fr?r.nameFr:r.nameEn)||s(r.nameEn)]:null},
};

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
