// Finds the screen a link leads to, so that menus and search name it the same way.
// Types only: the code and the reasons are in navigation-contract.mjs; a change there is made here too.
export interface NavScreen {id:string;route:string;en:string;fr:string}
export interface NavCatalog {shared:{screens:NavScreen[]};groups:Array<{modules:Array<{screens:NavScreen[]}>}>}
export function resolveScreenId(catalog:NavCatalog,href:string):string|null;
export function isNavigableStatus(status:string|undefined):boolean;
export const PLATFORM_HOME_AREAS:readonly string[];
export function platformHomeEmpty(state:{identityReady:boolean;signedIn:boolean;statuses:Readonly<Record<string,string>>}):boolean;
