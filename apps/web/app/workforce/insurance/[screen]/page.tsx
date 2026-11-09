import {notFound} from "next/navigation";
import {InsuranceWorkbench} from "../../../../components/insurance/InsuranceWorkbench";
type Screen=Parameters<typeof InsuranceWorkbench>[0]["screen"];
const ids=["M20-S01","M20-S02","M20-S03","M20-S04","M20-S05","M20-S06"] as const;
export function generateStaticParams(){return ids.map(screen=>({screen}));}
export default async function InsuranceScreen({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(ids as readonly string[]).includes(screen))notFound();
 return <InsuranceWorkbench screen={screen as Screen}/>;
}
