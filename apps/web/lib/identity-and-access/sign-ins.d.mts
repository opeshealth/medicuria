export type SignIn={at:string;succeeded:boolean;device:string;address:string|null};
export function parseSignIns(body:unknown):SignIn[]|null;
/** The staff ID the signed-in person signs in with, or null. */
export function parseOwnStaffId(body:unknown):string|null;
