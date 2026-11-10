import {PatientPortalGate} from "../../../components/m18/PatientPortalGate";
import {parseLocale} from "../../../lib/m18/documents";

export const dynamic = "force-dynamic";

export default async function PatientPortalPage({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}) {
 return <PatientPortalGate locale={parseLocale((await searchParams).lang)}/>;
}
