import {FormerRecords} from "../../../components/former-records/FormerRecords";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Former system records · Medicuria","Archives de l’ancien système · Medicuria");
/** The hospital's lists from the system it used before, for reading, printing and export only. The service decides which lists the person may read. */
export default function FormerRecordsPage(){return <FormerRecords/>;}
