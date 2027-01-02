/**
 * A bill of a pharmacy counter sale in the cashier's lists: the customer is not a patient (operations V1900). Its reference is the sale, so no patient
 * record is ever looked up or opened for it. Pure; tested in tests/pharmacy_counter_sales.test.mjs.
 */
type Row=Record<string,unknown>;
export const isCounterSale=(r:Row|undefined|null):boolean=>r?.accountKind==="COUNTER_SALE";
/** What the row says where a patient's name stands: the customer's name, or "Counter sale". "" for a patient's bill. */
export function saleCustomer(r:Row|undefined|null,lang:"en"|"fr"):string{
 if(!isCounterSale(r))return "";
 const name=typeof r?.customerName==="string"?r.customerName.trim():"";
 return name||(lang==="fr"?"Vente au comptoir":"Counter sale");
}
/** The patient a bill, a payment or a request is about, for a name or a record number; "" for a counter sale, whose reference is the sale. */
export const patientRefOf=(r:Row|undefined|null):string=>isCounterSale(r)||typeof r?.patientRef!=="string"?"":r.patientRef;
