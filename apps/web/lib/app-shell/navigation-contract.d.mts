export interface NavScreen {id:string;route:string;en:string;fr:string}
export interface NavCatalog {shared:{screens:NavScreen[]};groups:Array<{modules:Array<{screens:NavScreen[]}>}>}
export function resolveScreenId(catalog:NavCatalog,href:string):string|null;
export function isNavigableStatus(status:string|undefined):boolean;
