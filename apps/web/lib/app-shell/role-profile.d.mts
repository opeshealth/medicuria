// Which menu the signed-in person sees, worked out from checked token claims.
// Types only: the code and the reasons are in role-profile.mjs; a change there is made here too.
export function profileFromRoleClaims(claims:unknown):string|null;
export function profileFromPersona(claims:unknown):string|null;
export function profileFromClaims(claims:unknown):string|null;
export function profileFromPermissions(permissions:Iterable<string>|null|undefined):string|null;
export function resolveRoleProfile(input?:{claims?:unknown;demoMenu?:string|null;permissions?:Iterable<string>|null}):string|null;
export function profileHome(profile:string|null|undefined):string|null;
export function ownHomeArea(profile:string|null|undefined,statuses:Record<string,string|undefined>|null|undefined):string|null;
/** The person's own home cannot be chosen because the rights were not read. */
export function homeUnread(profile:string|null|undefined,statuses:Record<string,string|undefined>|null|undefined):boolean;
export function hiddenMenuEntries(known:Record<string,string[]|null|undefined>|null|undefined):string[];
