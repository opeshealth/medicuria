// Registers a delivered batch and proposes its receipt.
// Types only: the code and the reasons are in receive-delivery.mjs; a change there is made here too.
export type ReceiveField="medicine"|"batchNo"|"expiry"|"unit"|"quantity"|"place"|"source"|"reason";
export type Delivery={productCode:string;/** A batch already registered; empty for a new one. */batchId:string;batchNo:string;/** MM/YYYY */expiry:string;unit:string;quantity:string;place:string;source:string;reasonCode:string};
export type ReceivePost=(route:string,body:Record<string,unknown>)=>Promise<{ok:boolean;error:string;data?:Record<string,unknown>|null}>;
export function lastDayOf(text:unknown):string;
export function placeCode(text:unknown):string;
export function missingOf(f:Delivery):ReceiveField[];
export function receiveInOne(post:ReceivePost,f:Delivery):Promise<{done:true;batchId:string}|{done:false;batchId:string;stoppedAt:"batch"|"receipt";error:string}>;
