// Brings a person back to the page they were on when their session ended, only when the same person signs in again.
// Types only: the code and the reasons are in return-page.mjs; a change there is made here too.
type Response={cookies:{set:(name:string,value:string,options:Record<string,unknown>)=>unknown}};
export const RETURN_PAGE_COOKIE:string,LAST_PERSON_COOKIE:string,RETURN_PAGE_SECONDS:number,LAST_PERSON_SECONDS:number;
export function returnAddress(pathname:unknown,search?:URLSearchParams|null):string|null;
export function returnFor(address:unknown,lastPerson:unknown,person:string|null):string|null;
export function clearReturnPage(response:Response,expired:Record<string,unknown>):void;
