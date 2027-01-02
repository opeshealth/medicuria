export declare const NAV_CONDITIONS:Readonly<Record<string,Readonly<{read:string;holds:(body:unknown)=>boolean}>>>;
export declare function conditionsOf(menu:unknown):string[];
export declare function hiddenByCondition(item:{when?:string}|null|undefined,answers:Record<string,boolean>|null|undefined):boolean;
export declare function readNavConditions(names:string[],person:string|null|undefined,options?:{fetcher?:typeof fetch;storage?:Pick<Storage,"getItem"|"setItem">|null}):Promise<Record<string,boolean>>;
export declare function forgetNavConditions(storage?:Pick<Storage,"length"|"key"|"removeItem">|null):void;
