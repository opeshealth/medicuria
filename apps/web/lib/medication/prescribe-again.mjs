/**
 * "Prescribe again": the fields of the prescribing form, from an earlier prescription. Only a filled form: the prescriber reads it, changes it and
 * sends it, and every check (allergy, dose, interaction) runs again on the new order. The medicine is taken at its version approved today; when that
 * entry is no longer in the approved list it stays empty and the prescriber chooses again. The weight is never carried over.
 */
const text=v=>typeof v==="string"?v:"";
const part=v=>v&&typeof v==="object"?v:{};
export function prescribeAgain(order,approved){
 const o=part(order),dose=part(o.dose),route=part(o.route),freq=part(o.frequency),days=part(o.duration),qty=part(o.dispenseQuantity);
 const entry=(Array.isArray(approved)?approved:[]).find(e=>text(e?.id).toLowerCase()===text(o.formularyEntryId).toLowerCase()&&text(e?.id));
 return {found:Boolean(entry),form:{entry:entry?entry.id:"",version:entry?String(entry.versionNo):"",formulation:entry?text(entry.formulation):"",priority:"routine",
  dose:text(dose.value),unitSystem:text(dose.unitSystem),unitCode:text(dose.unitCode),
  // The route belongs to the entry: without the entry it is chosen again.
  routeSystem:entry?text(route.system):"",routeCode:entry?text(route.code):"",freqSystem:text(freq.system),freqCode:text(freq.code),asNeeded:o.asNeeded===true,
  duration:text(days.value),durationSystem:text(days.unitSystem),durationUnit:text(days.unitCode),qty:text(qty.value),qtySystem:text(qty.unitSystem),qtyUnit:text(qty.unitCode),
  indication:text(o.indicationText),notes:"",takeHome:false}};
}
