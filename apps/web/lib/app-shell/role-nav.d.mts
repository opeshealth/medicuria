/**
 * The menu of each job. A menu only chooses what is offered; it grants nothing.
 * Types only: the code and the reasons are in role-nav.mjs; a change there is made here too.
 */
import designed from "./role-nav.json";
declare const roleNav:typeof designed&{like:Record<string,string>};
export default roleNav;
export function dashboardProfile(profile:string|null|undefined):string|null;
