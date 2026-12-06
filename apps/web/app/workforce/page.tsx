import {redirect} from "next/navigation";
import {ModuleHome} from "../../components/app-shell/ModuleHome";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
type HomeRequest={searchParams:Promise<{area?:string|string[]}>};

export default async function WorkforceHome({searchParams}:HomeRequest){
 const [query,state]=await Promise.all([searchParams,loadShellState()]);
 const workArea=typeof query.area==="string"?query.area:undefined;
 // Another role's work-area home is not shown: back to the person's own workspace.
 const access=workArea?state.statuses[workArea]:undefined;
 if(access==="role"||access==="off")redirect("/workforce");
 return <ModuleHome scope="workforce" state={state} workArea={workArea}/>;
}
