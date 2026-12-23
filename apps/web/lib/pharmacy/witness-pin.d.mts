export function witnessRequestHash(dispenseId:string,actorId:string):string;
export function subjectOf(token:string):string;
export function pharmacyWitnessBody(route:string,body:Record<string,unknown>,actorId:string,options?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch}):Promise<{body:Record<string,unknown>;error?:undefined}|{error:string;status:number;body?:undefined}>;
