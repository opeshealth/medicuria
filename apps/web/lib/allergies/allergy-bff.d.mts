// The allergy routes of the web server: read a patient's allergies, record, correct, assess and reconcile them.
// Types only: the code and the reasons are in allergy-bff.mjs; a change there is made here too.
export type AllergyVerb="summary"|"history"|"reconciliations"|"record"|"correct"|"assess"|"prepare"|"decide";
export interface VerbSpec{method:"GET"|"POST";upstreamMethod?:"POST"|"PATCH";subject:"patient"|"allergy"|"reconciliation"|"none";cap:string;ifMatch?:boolean;path:(id:string)=>string}
export const VERBS:Readonly<Record<AllergyVerb,VerbSpec>>;
export const VOCABULARY:Readonly<Record<string,readonly string[]>>;
export function moduleAuthorized(env?:Record<string,string|undefined>):boolean;
export function parseEntry(value:unknown):Record<string,unknown>|null;
export function parseBody(verb:string,value:unknown):Readonly<Record<string,unknown>>|null;
export type HandleOptions={env?:Record<string,string|undefined>;fetcher?:typeof fetch};
export function handleAllergyRequest(request:Request,verb:string,subjectId:string|null,bodyText:string|null,options?:HandleOptions):Promise<Response>;
export function configuredCellOrigin(env?:Record<string,string|undefined>):string|null;
export function upstream(origin:string,path:string,bearer:string,fetcher:unknown,init:{method:string;body?:unknown;ifMatch?:number}):Promise<Response>;
