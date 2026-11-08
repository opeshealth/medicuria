import {notFound} from "next/navigation";
import {BloodBankWorkbench,SCREEN_IDS,type Screen} from "../../../../components/m15/BloodBankWorkbench";
export function generateStaticParams(){return SCREEN_IDS.map(screen=>({screen}));}
export default async function BloodBankScreen({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(SCREEN_IDS as readonly string[]).includes(screen))notFound();
 return <BloodBankWorkbench screen={screen as Screen}/>;
}
