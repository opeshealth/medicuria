import {notFound,redirect} from "next/navigation";
import {screenLabel,screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {requestLanguage} from "../../../../lib/app-shell/request-language";
import {translate} from "../../../../lib/billing-and-cashier/i18n";
import {BillingWorkbench,type Tab} from "../../../../components/billing-and-cashier/BillingWorkbench";

type Search={searchParams:Promise<{screen?:string|string[]}>};
const known=(value:unknown):value is string=>typeof value==="string"&&/^M19-(S0[1-7]|setup)$/.test(value);
/** The browser tab says what the page heading says: the billing page that is open, or the billing settings. */
export async function generateMetadata({searchParams}:Search){
 const value=(await searchParams).screen,lang=await requestLanguage();
 const title=!known(value)?translate(lang,"app.title"):value==="M19-setup"?translate(lang,"tab.setup"):screenLabel(value,lang);
 return {title:title+" · Medicuria"};
}
export default async function Page({searchParams}:Search){
 const value=(await searchParams).screen;
 if(value===undefined)redirect(screenPath("M19-S01"));
 if(!known(value))notFound();
 const initial=value.slice(4) as Tab;
 return <BillingWorkbench initial={initial}/>;
}
