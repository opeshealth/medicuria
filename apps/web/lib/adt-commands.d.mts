// Admission, bed and ward-access commands sent from the bed board to clinical-core.
// Types only: the code and the reasons are in adt-commands.mjs; a change there is made here too.
export function writeAdtEncounterCommand(request:Request,patientId:string,encounterId:string,options?:Record<string,unknown>):Promise<Response>;
export function readWardPrivilegeGrants(request:Request,wardId:string,options?:Record<string,unknown>):Promise<Response>;
export function writeWardPrivilegeGrant(request:Request,wardId:string,options?:Record<string,unknown>):Promise<Response>;
export function revokeWardPrivilegeGrant(request:Request,wardId:string,options?:Record<string,unknown>):Promise<Response>;
