import {notFound,redirect} from "next/navigation";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {BillingWorkbench,type Tab} from "../../../../components/m19/BillingWorkbench";

export const metadata={title:"Billing and cashier"};
export default async function Page({searchParams}:{searchParams:Promise<{screen?:string|string[]}>}){
 const value=(await searchParams).screen;
 if(value===undefined)redirect(screenPath("M19-S01"));
 if(typeof value!=="string"||!/^M19-(S0[1-7]|setup)$/.test(value))notFound();
 const initial=value.slice(4) as Tab;
 return <BillingWorkbench initial={initial}/>;
}
