export function safeSegments(parts:unknown):parts is string[];
export function allowed(method:"GET"|"POST",path:string):boolean;
export function query(method:"GET"|"POST",path:string,q:URLSearchParams):URLSearchParams|null;
export function commandIdOk(body:unknown):boolean;
