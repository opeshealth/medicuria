// Reads the whole medicines list, page by page.
// Types only: the code and the reasons are in formulary-pages.mjs; a change there is made here too.
export function readAllPages<T>(readPage:(page:number)=>Promise<{items?:T[];total?:number}|null>,options?:{size?:number;maxPages?:number;atOnce?:number}):Promise<{items:T[];complete:boolean}>;
