/** Shared server page of the drawn laboratory addresses (6-laboratory.html, /workforce/laboratory/<words>). Checks that the session may open the
 * laboratory before anything is drawn. */
import {redirect} from "next/navigation";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {dashboardProfile} from "../../lib/app-shell/role-nav.mjs";
import {LabDrawnScreen} from "./drawn/LabDrawnFrame";
import {LabViewerScope} from "./drawn/LabViewer";
import {labViewer} from "./lab-drawn-route";
import {LAB_PAGE_TEXT,type LabPage} from "./lab-pages-text";

/**
 * Server frame of a drawn laboratory page (/workforce/laboratory/<words>): a session that cannot open the laboratory work area, or a
 * laboratory switched off, goes back to its own workspace with the plain refusal notice, as the laboratory screens do. Every read on the
 * page still goes through /api/lab/proxy, which re-authorises.
 */
export async function labPageTitle(page:LabPage){
 const lang=await requestLanguage();
 return {title:LAB_PAGE_TEXT[lang==="fr"?"fr":"en"].title[page]+" · Medicuria"};
}
export async function LabPageRoute({page}:{page:LabPage}){
 const shell=await loadShellState(),access=shell.statuses.M11;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 return <LabViewerScope viewer={labViewer(dashboardProfile(shell.roleProfile),shell.statuses)}><LabDrawnScreen page={page}/></LabViewerScope>;
}
