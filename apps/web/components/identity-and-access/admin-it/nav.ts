/** Addresses of the drawn administration and IT pages (15-administration-it.html). Build every link between these pages here, so that a reload and the
 * back button keep working. */
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {ADMIN_IT_SCREEN_IDS,pageFor} from "../../../lib/identity-and-access/admin-it/model";

/**
 * The address of a drawn page. A page that is the default of its screen opens on the screen's own address; a page that shares a screen
 * with another (module competency, access requests, data erasure, settings) adds ?view=. A record adds &record=. The sidebar is the only
 * way between pages, and the address always says where the person is.
 */
const FIRST:Record<string,string>={};
for(const id of ADMIN_IT_SCREEN_IDS){const p=pageFor(id);if(p&&!FIRST[p])FIRST[p]=id;}
const SHARED:Record<string,string>={competency:"M33-S04",requests:"M33-S02",erasure:"M32-S05",settings:"M29-S01"};
export function pageHref(page:string,record?:string|null):string{
 if(page==="home")return "/workforce";
 const screen=SHARED[page]??FIRST[page];
 if(!screen)return "/workforce";
 let base="";
 try{base=screenPath(screen);}catch{return "/workforce";}
 const q=new URLSearchParams();
 if(pageFor(screen)!==page)q.set("view",page);
 if(record)q.set("record",record);
 const s=q.toString();
 return base+(s?"?"+s:"");
}
/** "Requests from the pharmacy" is no register of the drawing: it shares the address of the access requests, and ?view= names it. */
export const PHARMACY_VIEW="pharmacy";
export const pharmacyHref=(request?:string)=>screenPath("M33-S02")+"?view="+PHARMACY_VIEW+(request?"&record="+encodeURIComponent(request):"");
