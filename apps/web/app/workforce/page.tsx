import {redirect} from "next/navigation";
import {ModuleHome} from "../../components/app-shell/ModuleHome";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {moduleLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {requestLanguage} from "../../lib/app-shell/request-language";
type HomeRequest={searchParams:Promise<{area?:string|string[]}>};

export async function generateMetadata({searchParams}:HomeRequest){
 const [query,lang]=await Promise.all([searchParams,requestLanguage()]);
 const area=typeof query.area==="string"?query.area:undefined;
 const name=area==="management"?(lang==="fr"?"Direction de l’hôpital":"Hospital management"):area==="programmes"?(lang==="fr"?"Programmes de santé":"Health programmes"):area?moduleLabel(area,lang):(lang==="fr"?"Mon espace de travail":"My workspace");
 return {title:`${name} · Medicuria`};
}

export default async function WorkforceHome({searchParams}:HomeRequest){
 const [query,state]=await Promise.all([searchParams,loadShellState()]);
 const workArea=typeof query.area==="string"?query.area:undefined;
 // Another role's work-area home is not shown: back to the person's own workspace.
 const access=workArea?state.statuses[workArea]:undefined;
 if(access==="role"||access==="off")redirect("/workforce");
 return <ModuleHome scope="workforce" state={state} workArea={workArea}/>;
}
