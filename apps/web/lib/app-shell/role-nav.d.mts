import designed from "./role-nav.json";
declare const roleNav:typeof designed&{like:Record<string,string>};
export default roleNav;
export function dashboardProfile(profile:string|null|undefined):string|null;
