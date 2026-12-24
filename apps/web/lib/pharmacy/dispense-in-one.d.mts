// Runs the steps of a dispense in order from one form.
// Types only: the code and the reasons are in dispense-in-one.mjs; a change there is made here too.
export type DispenseIo={get:<X>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>,secret?:Record<string,string>)=>Promise<boolean>;review?:()=>Promise<boolean>};
export type DispenseInput={dispenseId?:string;orderRef:string;productCode:string;quantity:string;unit:string;locationCode:string;checks:string[];
 recipientRef:string;recipientCheckCode:string;instructionsAcknowledged:boolean;witness?:{witnessStaffId:string;witnessPin:string}};
export function dispenseInOne(io:DispenseIo,input:DispenseInput):Promise<{done:true;dispenseId:string}|{done:false;dispenseId:string;stoppedAt:string;reason:string}>;
