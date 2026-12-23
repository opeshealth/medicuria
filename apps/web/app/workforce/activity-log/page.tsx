import {ActivityLog} from "../../../components/audit/ActivityLog";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Activity log · Medicuria","Journal d’activité · Medicuria");
/** Holds no data and no right of its own: the audit service decides which lines this person is given. */
export default function Page(){return <ActivityLog/>;}
