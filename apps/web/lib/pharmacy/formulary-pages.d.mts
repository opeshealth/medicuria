export function readAllPages<T>(readPage:(page:number)=>Promise<{items?:T[];total?:number}|null>,options?:{size?:number;maxPages?:number;atOnce?:number}):Promise<{items:T[];complete:boolean}>;
