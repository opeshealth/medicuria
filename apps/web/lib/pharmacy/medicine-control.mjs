/**
 * Whether the hospital classified a medicine as controlled: its own PRODUCT_CONTROL rule in force, saved under the entry of the medicines list or under
 * its product code (DispenseService.productControl). A medicine without a rule is "none": it is not classified, and the service gives none of it.
 */
const s=v=>v==null?"":String(v),up=v=>s(v).toUpperCase();
const bodyOf=r=>{try{const v=typeof r?.body==="string"?JSON.parse(r.body):r?.body;return v&&typeof v==="object"?v:null;}catch{return null;}};
/** `shared`: the product code names two medicines, so a rule under the code says nothing certain about this one. */
export function controlOf(rules,{id,code},shared=false){
 const mine=k=>up(k)===up(id)||(!shared&&code&&up(k)===up(code));
 const pick=status=>{const l=rules.filter(r=>s(r.status)===status&&mine(r.configKey));return l.find(r=>up(r.configKey)===up(id))??l[0]??null;};
 const active=pick("ACTIVE"),body=bodyOf(active);
 return {state:!body?"none":body.controlled===true?"controlled":"not",waiting:Boolean(pick("PROPOSED")),body,
  // A new version replaces the rule in force only under the same key; a first rule is saved under the entry itself.
  key:up(active?.configKey||id)};
}
/** A controlled medicine always needs a witness: that is no choice of the form. */
export function controlBody({controlled,maxQty,unit,witness}){
 const q=s(maxQty).trim(),u=s(unit).trim();
 if(typeof controlled!=="boolean"||!/^\d{1,9}(\.\d{1,4})?$/.test(q)||Number(q)<=0||!u||u.length>20)return null;
 return {controlled,witnessRequired:controlled||witness===true,maxDispenseQuantity:q,unit:u};
}
