import {notFound} from "next/navigation";
import {GrantAdminWorkbench,type Screen} from "./GrantAdminWorkbench";
import {ScreensWorkbench,type ScreensId} from "./ScreensWorkbench";
import {PractitionerRegistry} from "../signing/PractitionerRegistry";
const grantIds=["M33-S03","M33-S05"] as const;
const screenIds=["M33-S01","M33-S02","M33-S04","M33-S06","M33-S07"] as const;
export const M33_SCREEN_IDS=[...grantIds,...screenIds];
export function M33Workstation({screen}:{screen:string}){
 if((grantIds as readonly string[]).includes(screen))return <GrantAdminWorkbench screen={screen as Screen}/>;
 if(screen==="M33-S04")return <><ScreensWorkbench screen="M33-S04"/><PractitionerRegistry/></>;
 if((screenIds as readonly string[]).includes(screen))return <ScreensWorkbench screen={screen as ScreensId}/>;
 notFound();
}
