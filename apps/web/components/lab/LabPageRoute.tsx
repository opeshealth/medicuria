import {redirect} from "next/navigation";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {LabDrawnScreen} from "./drawn/LabDrawnFrame";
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
 const access=(await loadShellState()).statuses.M11;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 return <LabDrawnScreen page={page}/>;
}
