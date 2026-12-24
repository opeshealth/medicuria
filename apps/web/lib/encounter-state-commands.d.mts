// Checks a patient in and starts the visit.
// Types only: the code and the reasons are in encounter-state-commands.mjs; a change there is made here too.
export declare function writeEncounterStateCommand(request:Request,patientId:string,encounterId:string,options?:Record<string,unknown>):Promise<Response>;
