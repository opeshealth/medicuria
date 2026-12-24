// Reads every page of a visit list, so that no visit is hidden after the first page.
// Types only: the code and the reasons are in worklist-pages.mjs; a change there is made here too.
export type PageRead={status:number;body:unknown};
export const MAX_PAGES:number;
export function isPagedWorklist(url:string):boolean;
export function readWorklistPages(url:string,read:(url:string)=>Promise<PageRead>):Promise<PageRead>;
