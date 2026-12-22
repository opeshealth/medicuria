type Response={cookies:{set:(name:string,value:string,options:Record<string,unknown>)=>unknown}};
export const RETURN_PAGE_COOKIE:string,LAST_PERSON_COOKIE:string,RETURN_PAGE_SECONDS:number,LAST_PERSON_SECONDS:number;
export function returnAddress(pathname:unknown,search?:URLSearchParams|null):string|null;
export function returnFor(address:unknown,lastPerson:unknown,person:string|null):string|null;
export function clearReturnPage(response:Response,expired:Record<string,unknown>):void;
