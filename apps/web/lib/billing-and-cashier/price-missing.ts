/** Services that were given and that no price covers yet (GET worklists/unpriced), as the cashier desk names them. */
type Item={[k:string]:unknown};
const text=(x:unknown)=>typeof x==="string"?x.trim():"";
/**
 * Kinds many hospitals never bill apart (the same list as DischargeClearance.EXPECTED in the billing service) and the consultation, which has its own
 * notice on the desk. They are left out, or the list would name every registration; so is a service that is free.
 */
const NOT_BILLED_APART=["REGISTRATION","BED","WARD_ROUND","BIRTH","ANTENATAL","TRANSFUSION","AMBULANCE","MORTUARY","SPECIALTY","CONSULTATION"];
export const priceExpected=<T extends Item>(items:readonly T[]):T[]=>items.filter(i=>i.reason!=="zero_value_charge"&&!NOT_BILLED_APART.includes(text(i.sourceKind)));
/** The service in words: its own name, else its kind. */
export const serviceName=(i:Item,kind:(code:string)=>string):string=>text(i.sourceLabel)||kind(text(i.sourceKind));
/** The names for one patient, each once. When only kinds of the first list wait, billing still said that a price is missing: those are named then. */
export function missingFor(items:readonly Item[],patientRef:unknown,kind:(code:string)=>string):string[]{
 const mine=items.filter(i=>text(i.patientRef)!==""&&text(i.patientRef)===text(patientRef)&&i.reason!=="zero_value_charge"),named=priceExpected(mine);
 return [...new Set((named.length?named:mine).map(i=>serviceName(i,kind)))];
}
