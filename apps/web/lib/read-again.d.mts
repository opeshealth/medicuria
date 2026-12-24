export function readTwice<T extends {status:number}>(read:()=>Promise<T>,options?:{wait?:number;stopped?:()=>boolean}):Promise<T>;
