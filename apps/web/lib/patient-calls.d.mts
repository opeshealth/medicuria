export declare const CALL_OUTCOMES:readonly ["REACHED","NO_ANSWER","MESSAGE_LEFT","WRONG_NUMBER"];
export declare function patientCallUpstream(method:string,segments:string[]|undefined,query:string):{path:string;write:boolean}|null;
export declare function parsePatientCall(v:unknown):Record<string,string>|null;
export declare function patientCalls(request:Request,segments:string[]|undefined,options?:Record<string,unknown>):Promise<Response>;
