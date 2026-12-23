/** Notifications of the health programmes. */
import {NoticesPage} from "../../../../components/programmes/drawn/Pages";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Notifications · Medicuria","Notifications · Medicuria");

export default async function ProgrammesNotices(){
  return <NoticesPage/>;
}

