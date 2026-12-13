import {redirect} from "next/navigation";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {ImagingDrawnPage} from "./ImagingDrawnPages";
import {TITLES,type ImagingPage} from "./imaging-drawn-text";

/**
 * Server frame of a drawn imaging page (/workforce/radiology/<words>): a session that cannot open the imaging work area goes back to its own
 * workspace with the plain refusal notice, as the imaging screens do. A module still behind its gate is not redirected: the page says it
 * is not switched on and reads nothing else. Every read still goes through /api/imaging/proxy, which re-authorises.
 */
export async function imagingPageTitle(page:ImagingPage){
 const lang=await requestLanguage();
 return {title:TITLES[lang==="fr"?"fr":"en"][page][0]+" · Medicuria"};
}
export async function ImagingPageRoute({page,order=null}:{page:ImagingPage;order?:string|null}){
 const shell=await loadShellState();
 if(shell.statuses.M12==="role")redirect("/workforce?refused=1");
 return <ImagingDrawnPage page={page} profile={shell.roleProfile??null} user={shell.user??null} staffId={shell.staffId??null} order={order}/>;
}
