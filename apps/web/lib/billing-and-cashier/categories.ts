/** What a bill is for, in the categories of the cashier's drawing. One rule for the desk, the reports and the cashier's home. */
export const CATS=["Consultation","Laboratory","Imaging","Pharmacy","Procedures","Ward","Theatre","Maternity","Other"] as const;
export type Cat=typeof CATS[number];
export const CAT_FR:Record<Cat,string>={Consultation:"Consultation",Laboratory:"Laboratoire",Imaging:"Imagerie",Pharmacy:"Pharmacie",Procedures:"Actes",Ward:"Hospitalisation",Theatre:"Bloc opératoire",Maternity:"Maternité",Other:"Autre"};
/** The service's order or source kinds, read as the drawn categories. An unknown kind is "Other": never guessed into a clinical one. */
export function catOf(code:unknown):Cat{
 const k=typeof code==="string"?code.toUpperCase():"";
 if(k==="CONSULTATION"||k==="REGISTRATION")return "Consultation";
 if(k==="LAB_TEST"||k==="LABORATORY")return "Laboratory";
 if(k==="IMAGING")return "Imaging";
 if(k==="MEDICATION"||k==="DISPENSE"||k==="PHARMACY")return "Pharmacy";
 if(k==="PROCEDURE"||k==="PROCEDURES"||k==="TRANSFUSION"||k==="PHYSIOTHERAPY"||k==="SPECIALTY")return "Procedures";
 if(k==="BED"||k==="WARD")return "Ward";
 if(k==="THEATRE"||k==="SURGERY")return "Theatre";
 if(k==="MATERNITY"||k==="DELIVERY"||k==="BIRTH"||k==="ANTENATAL")return "Maternity";
 return "Other";
}
/** An amount paid or still owed on a bill, shared over the bill's categories in proportion to their part of it (the service gives each category's
 * whole amount on the bill). The shares always add up to the amount; no categories, no shares: nothing is guessed. */
export function shareByCategory(categories:unknown,amount:number):[Cat,number][]{
 const by=new Map<Cat,number>();
 for(const c of Array.isArray(categories)?categories as {category?:unknown;amountMinor?:unknown}[]:[]){const k=catOf(c?.category),n=Number(c?.amountMinor);by.set(k,(by.get(k)??0)+(Number.isFinite(n)?n:0));}
 const parts=[...by],whole=parts.reduce((s,x)=>s+x[1],0);if(whole<=0)return [];
 let left=amount;return parts.map(([k,v],i)=>{const part=i===parts.length-1?left:Math.round(amount*v/whole);left-=part;return [k,part];});
}
