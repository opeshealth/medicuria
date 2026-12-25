// The commands that record observations.
// Types only: the code and the reasons are in longitudinal-observation-commands.mjs; a change there is made here too.
export const OBSERVATION_COMMANDS:Readonly<Record<string,{in:string[]}>>;
export type ObservationCommand={commandId:string;expectedRevision:number;operation:string;inputs:Readonly<Record<string,string|readonly Readonly<Record<string,string>>[]>>};
export function parseObservationCommand(value:unknown):ObservationCommand|null;
export function writeObservationCommand(request:Request,patientId:string,encounterId:string,options?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch;nowMs?:number}):Promise<Response>;
