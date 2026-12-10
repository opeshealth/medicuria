export type DispenseIo={get:<X>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>)=>Promise<boolean>;review?:()=>Promise<boolean>};
export type DispenseInput={dispenseId?:string;orderRef:string;productCode:string;quantity:string;unit:string;locationCode:string;checks:string[];
 recipientRef:string;recipientCheckCode:string;instructionsAcknowledged:boolean;witnessId:string;occurredAt:string};
export function dispenseInOne(io:DispenseIo,input:DispenseInput):Promise<{done:true;dispenseId:string}|{done:false;dispenseId:string;stoppedAt:string;reason:string}>;
