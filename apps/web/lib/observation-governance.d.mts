// Observation policies, readings held back for checking, critical limits and alerts.
// Types only: the code and the reasons are in observation-governance.mjs; a change there is made here too.
type Opt={env?:Record<string,string|undefined>;fetcher?:typeof fetch};
export const POLICY_KINDS:readonly string[];
export const POLICY_ACTIONS:Readonly<Record<string,{cap:string;optional:string[];required:string[]}>>;
export function parsePolicyProposal(v:unknown):Readonly<Record<string,string|number>>|null;
export function parsePolicyDecision(action:string,v:unknown):Readonly<{note?:string}>|null;
export function parseResolution(v:unknown):Readonly<{release:boolean;resolutionCode:string}>|null;
export function listPolicies(r:Request,o?:Opt):Promise<Response>;
export function proposePolicy(r:Request,o?:Opt):Promise<Response>;
export function decidePolicy(r:Request,policyId:string,action:string,o?:Opt):Promise<Response>;
export function listQuarantine(r:Request,o?:Opt):Promise<Response>;
export function listCorrections(r:Request,o?:Opt):Promise<Response>;
export function listCriticalLimits(r:Request,o?:Opt):Promise<Response>;
export function listStandardLimits(r:Request,o?:Opt):Promise<Response>;
export function parseReentry(v:unknown):Readonly<{expectedRevision:number}>|null;
export function reenterQuarantine(r:Request,quarantineId:string,o?:Opt):Promise<Response>;
export function resolveQuarantine(r:Request,quarantineId:string,o?:Opt):Promise<Response>;
export const ALERT_ACTIONS:Readonly<Record<string,string>>;
export const ALERT_ACTION_CODES:readonly string[];
export const ALERT_REFUSALS:readonly string[];
export function parseAlertChange(action:string,v:unknown):Readonly<{commandId:string;version:number;actionCode?:string;noteId?:string}>|null;
export function listAlerts(r:Request,o?:Opt):Promise<Response>;
export function changeAlert(r:Request,alertId:string,action:string,o?:Opt):Promise<Response>;
export function parseSettings(v:unknown):Readonly<Record<string,unknown>>|null;
export function facilitySettings(r:Request,o?:Opt):Promise<Response>;
export function parseDeviceVerification(v:unknown):Readonly<{commandId:string;version:number;required:boolean;reason:string}>|null;
export function parseDeviceApprovalMode(v:unknown):Readonly<{commandId:string;version:number;secondPerson:boolean;reason:string}>|null;
export function deviceVerification(r:Request,o?:Opt,sub?:"mode"|{proposalId:string;decision:string}):Promise<Response>;
