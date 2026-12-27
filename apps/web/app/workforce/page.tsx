/** /workforce: the home page after sign-in. It shows the home of the person's own job. */
import {redirect} from "next/navigation";
import {ModuleHome} from "../../components/app-shell/ModuleHome";
import {ownHomePage} from "../../lib/app-shell/own-home";
import {ownHomeArea} from "../../lib/app-shell/role-profile.mjs";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
type HomeRequest={searchParams:Promise<{area?:string|string[];refused?:string|string[]}>};

/** The tab title, the h1 and the menu label of the role home say the same thing (UI rule 1.5). */
export async function generateMetadata(){
 const lang=await requestLanguage();
 return {title:`${lang==="fr"?"Mon travail":"My work"} · Medicuria`};
}

export default async function WorkforceHome({searchParams}:HomeRequest){
 const [query,state]=await Promise.all([searchParams,loadShellState()]);
 const workArea=typeof query.area==="string"?query.area:undefined;
 // Another role's work-area home is not shown: back to the person's own workspace.
 const access=workArea?state.statuses[workArea]:undefined;
 // A right for one side task (a consent follow-up, the desk's own notes) does not make the area's "My work" part of the role.
 const sideOnly=workArea!==undefined&&state.statuses["home."+workArea]==="role"&&ownHomeArea(state.roleProfile,state.statuses)!==workArea;
 if(access==="off")redirect("/workforce?refused=off");
 if(access==="role"||sideOnly)redirect("/workforce?refused=1");
 // A job whose drawn My work is a page of its own opens it at once. After a refusal the person first reads the notice here, so two pages never send them back and forth.
 const switchedOff=query.refused==="off",refused=query.refused==="1"||switchedOff;
 const ownPage=state.identityReady&&state.signedIn&&!refused?ownHomePage(state.roleProfile,state.statuses,workArea):null;
 if(ownPage)redirect(ownPage);
 // A page this role cannot open sends the person here with a plain notice instead of a silent return.
 return <ModuleHome scope="workforce" state={state} workArea={workArea} refused={query.refused==="1"} switchedOff={switchedOff}/>;
}
