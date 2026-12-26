export type AwaitedImaging={encounterId:string;study:string};
export function parseAwaitedImaging(body:unknown):AwaitedImaging[]|null;
export function notNamed(text:string,studies:string[]):string[];
export function withAwaitedImaging(text:string,studies:string[],max:number):string|null;
