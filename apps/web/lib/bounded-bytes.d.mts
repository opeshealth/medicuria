// Reads an upload and stops as soon as it is larger than allowed.
// Types only: the code and the reasons are in bounded-bytes.mjs; a change there is made here too.
type Refused={ok:false;status:400|413};
export function readBoundedBytes(request:Request,maxBytes:number):Promise<{ok:true;bytes:Uint8Array<ArrayBuffer>}|Refused>;
export function readBoundedForm(request:Request,maxBytes:number):Promise<{ok:true;form:FormData}|Refused>;
