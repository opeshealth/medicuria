import {PatientPortalGate} from "../../../components/m18/PatientPortalGate";
import {requestLanguage} from "../../../lib/app-shell/request-language";
import type {Screen} from "../../../components/m18/PatientPortal";
import {notFound} from "next/navigation";

export const dynamic = "force-dynamic";

export default async function PatientPortalPage({searchParams}:{searchParams:Promise<{lang?:string|string[];screen?:string|string[]}>}) {
 const params=await searchParams;
 if(params.screen!==undefined&&(typeof params.screen!=="string"||!/^M18-S(01|02|03|04|05|06|08|09)$/.test(params.screen)))notFound();
 const initial=(typeof params.screen==="string"?params.screen.slice(4):"S01") as Screen;
 return <PatientPortalGate locale={await requestLanguage(params.lang)} initial={initial}/>;
}
