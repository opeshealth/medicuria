export type PageRead={status:number;body:unknown};
export const MAX_PAGES:number;
export function isPagedWorklist(url:string):boolean;
export function readWorklistPages(url:string,read:(url:string)=>Promise<PageRead>):Promise<PageRead>;
