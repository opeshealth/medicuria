// The routes for giving medicines: due doses, bedside check, witness, given or not given, correction.
// Types only: the code and the reasons are in dose-administration-bff.mjs; a change there is made here too.
export type MedicationVerb="mar"|"history"|"fhir"|"check"|"witness"|"witnessPin"|"administer"|"outcome"|"correct"|"worklist"|"witnessRequests"|"checkWitness"|"correctionWitnesses"|"pickLists"|"countersignQueue"|"countersign"|"daySummary";
export interface VerbSpec{method:"GET"|"POST";upstreamMethod?:"POST";subject:"patient"|"dose"|"check"|"correction"|"none";paged?:boolean;cap:string;ifMatch?:boolean;bindDose?:boolean;pinProof?:boolean;path:(id:string)=>string}
export const VERBS:Readonly<Record<MedicationVerb,VerbSpec>>;
export const VOCABULARY:Readonly<Record<string,readonly string[]>>;
export function moduleAuthorized(env?:Record<string,string|undefined>):boolean;
export function parseBody(verb:string,value:unknown):Readonly<Record<string,unknown>>|null;
export type HandleOptions={env?:Record<string,string|undefined>;fetcher?:typeof fetch};
export function handleDoseAdministrationRequest(request:Request,verb:string,subjectId:string|null,bodyText:string|null,options?:HandleOptions):Promise<Response>;
export function configuredCellOrigin(env?:Record<string,string|undefined>):string|null;
export function upstream(origin:string,path:string,bearer:string,fetcher:unknown,init:{method:string;body?:unknown;ifMatch?:number}):Promise<Response>;
export function pagedQuery(url:URL):string|null;
export function windowQuery(url:URL):string|null;
