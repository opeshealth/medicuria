// The prescribing routes of the web server.
// Types only: the code and the reasons are in medication-bff.mjs; a change there is made here too.
export type MedicationVerb="entryRoutes"|"allergyCheck"|"worklist"|"queue"|"reviewDue"|"reviewSettings"|"reviewSettingsChange"|"patientOrders"|"reconciliations"|"detail"|"draft"|"revise"|"assess"|"check"|"authorize"|"reassess"|"transition"|"prepare"|"decide"|"contentReview"|"configList"|"configPropose"|"configApprove"|"configRetire"|"doses"|"asNeededDose"|"roundTimes"|"firstDose"|"roundTimesChange"|"witnessList"|"witnessListChange"|"interactionScreen"|"interactionReview"|"prescription";
export interface VerbSpec{method:"GET"|"POST";subject:"none"|"patient"|"order"|"reconciliation"|"configVersion"|"entryVersion"|"frequency";cap:string;or?:string[];path:(id:string)=>string}
export const VERBS:Readonly<Record<MedicationVerb,VerbSpec>>;
export const VOCABULARY:Readonly<Record<string,readonly string[]>>;
export const INTERACTION_VOCABULARY:Readonly<{SEVERITIES:readonly string[];ACTIONS:readonly string[]}>;
export const MAX_BODY:number;
export const MAX_LIST_BODY:number;
export function bodyLimit(verb:string):number;
export const INTERACTION_ACK:"SCREENING_NOT_CONFIGURED";
export function moduleAuthorized(env?:Record<string,string|undefined>):boolean;
export function parseBody(verb:string,value:unknown):Readonly<Record<string,unknown>>|null;
export type HandleOptions={env?:Record<string,string|undefined>;fetcher?:typeof fetch};
export function handleMedicationRequest(request:Request,verb:string,subjectId:string|null,bodyText:string|null,options?:HandleOptions):Promise<Response>;
export function configuredCellOrigin(env?:Record<string,string|undefined>):string|null;
