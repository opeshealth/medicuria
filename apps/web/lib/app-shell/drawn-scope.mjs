/**
 * What is left of the staff UI after the owner's order to delete every undrawn screen (drawn-scope.json).
 * Chooses pages only: it grants nothing, and every service still enforces access.
 */
import scope from "./drawn-scope.json" with {type:"json"};
import catalog from "./catalog.json" with {type:"json"};
import {dashboardProfile} from "./role-nav.mjs";

const PROFILES=new Set(scope.profiles);
const REMOVED=new Set(scope.removed);
const screens=[...catalog.shared.screens,...catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens))];
const REMOVED_ROUTES=screens.filter(screen=>REMOVED.has(screen.id)).map(screen=>screen.route);

/** True when this menu profile (designed R-code or hospital job) belongs to a drawn job. Unknown is not drawn. */
export function isDrawnProfile(profile){
 if(typeof profile!=="string"||!profile)return false;
 return PROFILES.has(profile)||PROFILES.has(dashboardProfile(profile)??"");
}
/** True when the screen id still exists (it was not deleted as undrawn). */
export function isKeptScreen(id){return typeof id==="string"&&!REMOVED.has(id);}
/** True when the address is a deleted undrawn screen (its catalogue address or a page below it). */
export function isRemovedRoute(pathname){
 if(typeof pathname!=="string")return false;
 const path=pathname.replace(/\/+$/,"")||"/";
 return REMOVED_ROUTES.some(route=>path===route||path.startsWith(route+"/"));
}
