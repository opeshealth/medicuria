import {notFound} from "next/navigation";
import {SpecialtyWorkbench,type Screen} from "../../../../components/specialty/SpecialtyWorkbench";
const ids=["M17-S01","M17-S02","M17-S03","M17-S04"] as const;
export function generateStaticParams(){return ids.map(screen=>({screen}));}
export default async function SpecialtyRoute({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(ids as readonly string[]).includes(screen))notFound();
 return <SpecialtyWorkbench screen={screen as Screen}/>;
}
