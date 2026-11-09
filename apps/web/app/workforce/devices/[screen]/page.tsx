import {notFound} from "next/navigation";
import {M36Workbench} from "../../../../components/m36/M36Workbench";
import {screens,type Screen} from "../../../../lib/m36/screens";
export function generateStaticParams(){return screens.map(s=>({screen:s.id}));}
export default async function DeviceIntegrationScreen({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!screens.some(s=>s.id===screen))notFound();
 return <M36Workbench screen={screen as Screen}/>;
}
