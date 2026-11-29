import {ModuleHome} from "../../components/app-shell/ModuleHome";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
type HomeRequest={searchParams:Promise<{area?:string|string[]}>};

export default async function WorkforceHome({searchParams}:HomeRequest){
 const [query,state]=await Promise.all([searchParams,loadShellState()]);
 const workArea=typeof query.area==="string"?query.area:undefined;
 return <ModuleHome scope="workforce" state={state} workArea={workArea}/>;
}
