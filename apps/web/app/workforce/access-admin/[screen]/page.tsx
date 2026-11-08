import {notFound} from "next/navigation";
import {GrantAdminWorkbench,type Screen} from "../../../../components/m33/GrantAdminWorkbench";
import {ScreensWorkbench,type ScreensId} from "../../../../components/m33/ScreensWorkbench";
const grantIds=["M33-S03","M33-S05"] as const;
const screenIds=["M33-S01","M33-S02","M33-S04","M33-S06","M33-S07"] as const;
export function generateStaticParams(){return [...grantIds,...screenIds].map(screen=>({screen}));}
export default async function M33Route({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if((grantIds as readonly string[]).includes(screen))return <GrantAdminWorkbench screen={screen as Screen}/>;
 if((screenIds as readonly string[]).includes(screen))return <ScreensWorkbench screen={screen as ScreensId}/>;
 notFound();
}
