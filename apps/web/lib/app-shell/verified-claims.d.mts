export type VerifiedClaims={sub:string;name?:unknown;preferred_username?:unknown;synqoria_facility?:unknown;facility_id?:unknown;synqoria_permissions?:unknown;[key:string]:unknown};
export function verifiedClaims(token:string,options:{issuer:string;audience:string;jwks:unknown;now?:number}):VerifiedClaims|null;
