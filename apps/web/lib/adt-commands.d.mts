export function writeAdtEncounterCommand(request:Request,patientId:string,encounterId:string,options?:Record<string,unknown>):Promise<Response>;
export function readWardPrivilegeGrants(request:Request,wardId:string,options?:Record<string,unknown>):Promise<Response>;
export function writeWardPrivilegeGrant(request:Request,wardId:string,options?:Record<string,unknown>):Promise<Response>;
export function revokeWardPrivilegeGrant(request:Request,wardId:string,options?:Record<string,unknown>):Promise<Response>;
