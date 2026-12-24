// Keeps one command number for one intention, so a retry is not a second command.
// Types only: the code and the reasons are in intent-call.mjs; a change there is made here too.
export type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
export declare function intentKey(path:string,body:unknown):string;
export declare function intentCall<C extends Call>(call:C,store:Map<string,string>,mint?:()=>string):C;
