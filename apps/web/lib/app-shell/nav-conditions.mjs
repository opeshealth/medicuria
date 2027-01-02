/**
 * Menu lines that show only to whoever the hospital picked ("when" on a drawn menu item of role-nav.json).
 *
 * A condition has a name, a same-origin read the server answers for the signed-in person, and a test of that answer. The menu asks after the first
 * paint, once per person and address in a browser tab, and keeps the answer until sign-out or the lock screen. Until it is answered, when the read fails, or when the name
 * is not known here, the line stays hidden. It hides or shows a line only: the page and every step behind it are checked again by the server.
 *
 * A new "who may" pick is one entry below and "when":"<name>" on its menu line.
 */
export const NAV_CONDITIONS=Object.freeze({
 // The person reviews emergency (break-glass) accesses: by a job the hospital chose (m33.emergencyAccess.reviewJobs) or by name in the identity database.
 reviewsEmergencyAccess:Object.freeze({read:"/api/identity-and-access/screens/my-authorities",
  holds:body=>Array.isArray(body?.emergencyAccess)&&body.emergencyAccess.includes("REVIEW")}),
 // The person's job is one the hospital picked to pay supplier bills (M19 supplier_bill_payer): the cashier and the billing officer get Expenses.
 paysSupplierBills:Object.freeze({read:"/api/billing-and-cashier/proxy/expenses?limit=1",holds:body=>body?.canPayBills===true}),
 // The person's job is one the hospital picked to approve the opening stock file of the stores (M22 opening_stock_approvers).
 // Counter sale: the service answers whether this person's job sells and the hospital has it switched on, both in one.
 sellsAtCounter:Object.freeze({read:"/api/pharmacy/proxy/counter-sales",holds:body=>body?.maySell===true}),
 approvesOpeningStock:Object.freeze({read:"/api/operations/proxy/M22/stores/opening-stock?limit=1",holds:body=>body?.mayDecide===true}),
});
/** The condition names a drawn menu uses, each once, in a fixed order. */
export function conditionsOf(menu){
 const items=[...(menu?.sections??[]).flatMap(section=>section.items??[]),...(menu?.after??[])];
 return [...new Set(items.flatMap(item=>typeof item?.when==="string"?[item.when]:[]))].sort();
}
/** Is this line hidden by its condition? A line without one never is; a line with one shows only on a positive answer. */
export const hiddenByCondition=(item,answers)=>typeof item?.when==="string"&&answers?.[item.when]!==true;
const STORE="medicuria.navWhen.";
const asked=new Map();
function stored(person,storage){
 try{const v=JSON.parse(storage?.getItem(STORE+person)??"null");return v&&typeof v==="object"&&!Array.isArray(v)?v:{};}catch{return {};}
}
/**
 * The answers for these names, for this person: {name:true|false}. A name whose read failed is left out (hidden, and asked again at the next page load);
 * an unknown name is left out too. One read per address however many names use it.
 */
export async function readNavConditions(names,person,{fetcher=globalThis.fetch,storage=typeof sessionStorage==="undefined"?null:sessionStorage}={}){
 if(!person)return {};
 const known=[...new Set(names)].filter(name=>Object.hasOwn(NAV_CONDITIONS,name));
 const kept=stored(person,storage),out={};
 for(const name of known)if(typeof kept[name]==="boolean")out[name]=kept[name];
 const missing=known.filter(name=>!(name in out));
 await Promise.all([...new Set(missing.map(name=>NAV_CONDITIONS[name].read))].map(async url=>{
  const key=person+"\n"+url;
  if(!asked.has(key))asked.set(key,Promise.resolve().then(()=>fetcher(url,{credentials:"same-origin",headers:{accept:"application/json"}}))
   .then(r=>r.ok?r.json():null).catch(()=>null).then(body=>{if(body===null)asked.delete(key);return body;}));
  const body=await asked.get(key);
  if(body===null||typeof body!=="object")return;
  for(const name of missing)if(NAV_CONDITIONS[name].read===url)out[name]=NAV_CONDITIONS[name].holds(body)===true;
 }));
 try{if(missing.some(name=>name in out))storage?.setItem(STORE+person,JSON.stringify({...kept,...out}));}catch{/* no storage: asked again at the next page load */}
 return out;
}
/** Forget what this tab was told: at sign-out and at the lock screen, so the next sign-in is asked again. */
export function forgetNavConditions(storage=typeof sessionStorage==="undefined"?null:sessionStorage){
 asked.clear();
 try{for(let i=(storage?.length??0)-1;i>=0;i--){const key=storage.key(i);if(key?.startsWith(STORE))storage.removeItem(key);}}catch{/* storage unavailable */}
}
