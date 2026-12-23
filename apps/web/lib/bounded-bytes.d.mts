type Refused={ok:false;status:400|413};
export function readBoundedBytes(request:Request,maxBytes:number):Promise<{ok:true;bytes:Uint8Array<ArrayBuffer>}|Refused>;
export function readBoundedForm(request:Request,maxBytes:number):Promise<{ok:true;form:FormData}|Refused>;
