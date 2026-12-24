// The commands that verify, correct and invalidate observations.
// Types only: the code and the reasons are in longitudinal-observation-lifecycle.mjs; a change there is made here too.
export const LIFECYCLE_COMMANDS:Readonly<Record<string,{in:string[];extra:string|null}>>;
export const CORRECTION_REASON_KEY:string;
export type LifecycleCommand={commandId:string;expectedRevision:number;operation:string;inputs:Readonly<Record<string,string>>};
export function parseLifecycleCommand(value:unknown):LifecycleCommand|null;
export function writeLifecycleCommand(request:Request,patientId:string,encounterId:string,options?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch;nowMs?:number}):Promise<Response>;
