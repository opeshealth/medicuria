// Opens a visit record in clinical-core.
// Types only: the code and the reasons are in encounter-provisioning.mjs; a change there is made here too.
export declare function writeEncounterProvisioning(request:Request,patientId:string,encounterId:string,options?:Record<string,unknown>):Promise<Response>;
