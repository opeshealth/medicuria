import {notFound} from "next/navigation";
import {BillingWorkbench,type Tab} from "../../../../components/m19/BillingWorkbench";

export const metadata={title:"Revenue billing (M19)"};
export default async function Page({searchParams}:{searchParams:Promise<{screen?:string|string[]}>}){
 const value=(await searchParams).screen;
 if(value!==undefined&&(typeof value!=="string"||!/^M19-(S0[1-7]|setup)$/.test(value)))notFound();
 const initial=(typeof value==="string"?value.slice(4):"S01") as Tab;
 return <BillingWorkbench initial={initial}/>;
}
