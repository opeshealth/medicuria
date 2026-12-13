import {notFound,redirect} from "next/navigation";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {RECORD_PAGES,validRecordId,type RecordKind} from "./detail-routes.mjs";
// <total-pharmacy-lab>
import {dashboardProfile} from "../../lib/app-shell/role-nav.mjs";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
/** The pharmacist (R11) and the laboratory (R15) see only their drawn screens (owner, 13 Dec 2026: "a total swap"): a prescription, a
 * medicine or a laboratory order opens on the drawn page that holds it, never on the older record page. */
const DRAWN_RECORD:Record<string,Partial<Record<RecordKind,(id:string)=>string>>>={
 R11:{prescription:id=>screenPath("M13-S01")+"?order="+encodeURIComponent(id),medicine:()=>screenPath("M30-S02")},
 R15:{labOrder:id=>screenPath("M11-S01")+"?order="+encodeURIComponent(id)},
};
// </total-pharmacy-lab>

/**
 * Server check before a record page renders: a malformed reference is "not found" (nothing is read), and a role that cannot open
 * the owning work area, or a work area switched off, goes back to the person's own workspace with the plain refusal notice (L-05), as the list screens do.
 * The service still decides per record; this only avoids rendering a page the session cannot use.
 */
export async function guardRecordPage(kind:RecordKind,id:string):Promise<string>{
 if(!validRecordId(id))notFound();
 const shell=await loadShellState(),page=RECORD_PAGES[kind],statuses=shell.statuses;
 // <total-pharmacy-lab>
 const drawnRole=dashboardProfile(shell.roleProfile)??"";
 if(Object.hasOwn(DRAWN_RECORD,drawnRole)){const to=DRAWN_RECORD[drawnRole][kind];redirect(to?to(id.toLowerCase()):"/workforce?refused=1");}
 // </total-pharmacy-lab>
 // A record several work areas open (a medicine) renders when any one of them is open to the person.
 const modules=page.modules??[page.module];
 if(modules.every(m=>statuses[m]==="role"||statuses[m]==="off"))redirect("/workforce?refused=1");
 return id.toLowerCase();
}

/** The browser tab title: the same words as the page's h1. */
export async function recordTitle(title:{en:string;fr:string}){
 const lang=await requestLanguage();
 return {title:title[lang==="fr"?"fr":"en"]+" · Medicuria"};
}
