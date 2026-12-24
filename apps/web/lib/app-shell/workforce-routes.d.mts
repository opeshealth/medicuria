// The register of staff screens: address, name and module label of each, in both languages.
// Types only: the code and the reasons are in workforce-routes.mjs; a change there is made here too.
export interface WorkforceScreen {id:string;en:string;fr:string;route:string;legacyRoute?:string}
export const screens:readonly WorkforceScreen[];
export const roleHomes:Readonly<Record<string,string>>;
export function screenPath(id:string):string;
export function screenLabel(id:string,lang?:"en"|"fr"):string;
export function moduleLabel(id:string,lang?:"en"|"fr"):string;
export function homePath(area?:string|null):string;
export function homeArea(path:string):string|null;
export function moduleAnchor(id:string):string;
export function sameView(a:string,b:string):boolean;
export function screenIdForHref(href:string):string|null;
export function billingTabPath(tab:string):string;
export function billingTabForHref(href:string):string|null;
export function patientTabForHref(href:string):string|null;
export function canonicalRedirect(pathname:string,search:URLSearchParams|string):string|null;

export function formReference(id:string):string;
export function permissionLabel(permission:string,area:string,lang?:"en"|"fr"):string;
export function specificationLabel(value:string,lang?:"en"|"fr",area?:string):string;

export function handoffScreenId(href:unknown,origin:string):string|null;
