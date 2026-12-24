/** The patient's own pages. The address names a screen in plain words; older coded addresses still work. */
import {PatientPortalGate} from "../../../components/patient-portal/PatientPortalGate";
import {requestLanguage} from "../../../lib/app-shell/request-language";
import type {Screen} from "../../../components/patient-portal/PatientPortal";
import {notFound} from "next/navigation";

export const dynamic = "force-dynamic";

export default async function PatientPortalPage({searchParams}:{searchParams:Promise<{lang?:string|string[];screen?:string|string[]}>}) {
 const params=await searchParams;
// Readable names in the address; the older coded form is still accepted so saved links keep working.
 const NAMES:Record<string,string>={home:"S01",record:"S02",booking:"S03",appointment:"S04",messages:"S05","new-message":"S06",bills:"S08",preferences:"S09",care:"care",family:"family",reports:"reports",notices:"notices",help:"help"};
 const asked=params.screen;
 const code=asked===undefined?"S01":typeof asked!=="string"?null:Object.hasOwn(NAMES,asked)?NAMES[asked]:/^M18-S(01|02|03|04|05|06|08|09)$/.test(asked)?asked.slice(4):null;
 if(!code)notFound();
 const initial=code as Screen;
 return <PatientPortalGate locale={await requestLanguage(params.lang)} initial={initial}/>;
}
