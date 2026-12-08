export type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
export declare function intentKey(path:string,body:unknown):string;
export declare function intentCall<C extends Call>(call:C,store:Map<string,string>,mint?:()=>string):C;
