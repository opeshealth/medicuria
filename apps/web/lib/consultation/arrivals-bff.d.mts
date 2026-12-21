export function staffUpstream(method:string,segments:string[],query:string):string|null;
export function selfUpstream(method:string,segments:string[],query:string):string|null;
export function deskActionBody(value:unknown):boolean;
export function selfBody(value:unknown):Record<string,unknown>|null;
export function arrivals(request:Request,segments:string[],options?:Record<string,unknown>):Promise<Response>;
export function selfCheckIn(request:Request,segments:string[],options?:Record<string,unknown>):Promise<Response>;
