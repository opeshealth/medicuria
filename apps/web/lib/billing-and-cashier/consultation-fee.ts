/** Which price item is the consultation fee (GET consultation-fees/setup): the rows of the card and the choices of its form. Pure, unit-tested. */
export type FeeRow={mappingId:string;sourceCode:string;chargeCode:string;status:"ACTIVE"|"DRAFT";description?:string|null;descriptionFr?:string|null;currency?:string|null;amountMinor?:number|null;proposedByMe:boolean;ownDecisionAllowed?:boolean};
export type FeeSetup={holdsPatient:boolean;fees:FeeRow[];pointsAvailable:boolean;points:{code:string;name:string|null}[]};
/** The code of the fee every consultation point without its own takes. */
export const EVERY_POINT="ARRIVAL";
/** The visit type a fee may be limited to (a code like POINT:FOLLOW_UP), in the words of reception. */
export const VISIT_TYPE:Record<string,string>={NEW_PROBLEM:"New problem",FOLLOW_UP:"Follow-up",EMERGENCY:"Emergency"};
/** The place a fee is for: "" is every consultation point, otherwise the name of the point (its code when the name is not known). */
export function feePlace(sourceCode:string,points:FeeSetup["points"]):{place:string;visit:string}{
 if(sourceCode===EVERY_POINT)return {place:"",visit:""};
 const [code,visit=""]=sourceCode.split(":");
 return {place:points.find(p=>p.code===code)?.name?.trim()||code,visit:VISIT_TYPE[visit]??visit};
}
/** The body that proposes a price item as the fee of a point; another person approves it. */
export const feeProposal=(sourceCode:string,chargeCode:string)=>({sourceKind:"TRIAGE_ARRIVAL",sourceCode,chargeCode});
