// The device routes a browser may use. Routes meant for gateways are not among them.
// Types only: the code and the reasons are in proxy-policy.mjs; a change there is made here too.
export function safeSegments(parts:unknown):parts is string[];
export function allowed(method:"GET"|"POST",path:string):boolean;
export function query(method:"GET"|"POST",path:string,q:URLSearchParams):URLSearchParams|null;
export function commandIdOk(body:unknown):boolean;
