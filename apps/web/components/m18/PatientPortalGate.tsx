import {cookies} from "next/headers";
import {PatientPortalEntry} from "./PatientPortalEntry";
import type {Screen} from "./PatientPortal";
import {patientCookieName} from "../../lib/m18/patient-policy";
import type {Locale} from "../../lib/m18/patient-i18n";
/** Cookie presence only controls mounting; existing server API verification authorizes every request. */
export async function PatientPortalGate({locale,initial}:{locale:Locale;initial?:Screen}){
 const name=patientCookieName();
 const present=name!==null&&(await cookies()).has(name);
 return <PatientPortalEntry locale={locale} initial={initial} present={present} configured={name!==null}/>;
}
