// P03: canonical task selection; never interprets or grants user permissions.
import {screenIdForHref} from "./workforce-routes.mjs";
const ORIGIN="https://medicuria.invalid";
const asUrl=value=>new URL(value||"/",ORIGIN);
export function resolveScreenId(catalog,href){
 const registered=screenIdForHref(href);if(registered&&[...catalog.shared.screens,...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens))].some(s=>s.id===registered))return registered;
 const current=asUrl(href);
 const screens=[...catalog.shared.screens,...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens))];
 const candidates=screens.filter(screen=>asUrl(screen.route).pathname===current.pathname);
 if(!candidates.length)return null;
 const task=current.searchParams.get("screen");
 if(task)return candidates.find(screen=>asUrl(screen.route).searchParams.get("screen")===task)?.id??null;
 if(current.hash&&/^#S0[1-7]$/.test(current.hash)){
  const selected=candidates.find(screen=>screen.id==="M19-"+current.hash.slice(1));
  if(selected)return selected.id;
 }
 if(candidates.length===1)return candidates[0].id;
 if(!current.hash){
  // Existing unqualified patient-portal and billing routes render their S01 task.
  return candidates.find(screen=>screen.id.endsWith("-S01"))?.id??null;
 }
 return null;
}
export function isNavigableStatus(status){return status==="available"||status==="check";}
/** The areas whose starting tasks the platform home (/platform) lists. It is offered only to a person who can open one of them; for anybody else it is empty. */
export const PLATFORM_HOME_AREAS=Object.freeze(["M39","M40","M34","M35"]);
/** True when the server read the rights and the platform home would hold nothing for this person: the page then leads back to their own work. */
export const platformHomeEmpty=state=>!!state.identityReady&&!!state.signedIn&&!PLATFORM_HOME_AREAS.some(id=>isNavigableStatus(state.statuses[id]));
