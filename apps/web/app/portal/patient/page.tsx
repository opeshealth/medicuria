import {PatientPortalGate} from "../../../components/m18/PatientPortalGate";
import {parseLocale} from "../../../lib/m18/documents";
import type {Screen} from "../../../components/m18/PatientPortal";

export const dynamic = "force-dynamic";

export default async function PatientPortalPage({searchParams}:{searchParams:Promise<{lang?:string|string[];screen?:string|string[]}>}) {
 const params=await searchParams;
 const initial=typeof params.screen==="string"&&/^M18-S(01|02|03|04|05|06|08|09)$/.test(params.screen)
  ?params.screen.slice(4) as Screen:"S01";
 return <PatientPortalGate locale={parseLocale(params.lang)} initial={initial}/>;
}
