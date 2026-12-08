import {redirect} from "next/navigation";
import {ModuleHome} from "../../components/app-shell/ModuleHome";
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
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 // A page this role cannot open sends the person here with a plain notice instead of a silent return.
 return <ModuleHome scope="workforce" state={state} workArea={workArea} refused={query.refused==="1"}/>;
}
