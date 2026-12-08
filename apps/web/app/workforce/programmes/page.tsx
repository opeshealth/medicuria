import {redirect} from "next/navigation";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import roleNav from "../../../lib/app-shell/role-nav.json";

type Group={links?:{href:string}[]};
const MENUS=roleNav.roles as unknown as Record<string,{groups:Group[]}>;
/** Programme areas in the order offered to a person whose role menu is unknown; each page is still authorised by the programmes service. */
const AREAS=["/workforce/programmes/surveillance/line-list","/workforce/programmes/universal-health-coverage/dashboard","/workforce/programmes/health-financing/dashboard",
 "/workforce/programmes/exchange/connection","/workforce/programmes/exchange/inbox","/workforce/programmes/malaria/dashboard"];

/** The programmes entry opens the first programme page this person may use: the first page of their own role menu, otherwise the first
 * area whose read permission the service granted. Never a page the session is known to lack (for example the connection settings). */
export default async function ProgrammesIndex(){
 const state=await loadShellState();
 const hidden=new Set(state.hiddenMenu??[]);
 // The most specific permission entry of a page decides (the exchange inbox has its own, apart from the rest of the exchange).
 const entryOf=(href:string)=>Object.keys(roleNav.permissions).filter(entry=>href===entry||href.startsWith(entry+"/")).sort((a,b)=>b.length-a.length)[0];
 const blocked=(href:string)=>{const entry=entryOf(href);return !!entry&&hidden.has(entry);};
 const own=(state.roleProfile?MENUS[state.roleProfile]?.groups??[]:[]).flatMap(group=>(group.links??[]).map(link=>link.href)).filter(href=>href.startsWith("/workforce/programmes/"));
 const target=[...own,...AREAS].find(href=>!blocked(href))??"/workforce/programmes/exchange/inbox";
 redirect(target);
}
