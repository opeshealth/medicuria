import {notFound} from "next/navigation";
import {GrantAdminWorkbench,type Screen} from "../../../../components/m33/GrantAdminWorkbench";
const ids=["M33-S03","M33-S05"] as const;
export function generateStaticParams(){return ids.map(screen=>({screen}));}
export default async function M33Route({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(ids as readonly string[]).includes(screen))notFound();
 return <GrantAdminWorkbench screen={screen as Screen}/>;
}
