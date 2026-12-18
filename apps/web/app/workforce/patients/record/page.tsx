import PatientRecordPage from "../../../../components/encounters/PatientRecordPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Patient record · Medicuria","Dossier du patient · Medicuria");
/** The one patient record (12 tabs). The patient is handed over by the previous screen or chosen here; the address carries no identifier. */
export default function PatientRecordRoute(){return <PatientRecordPage/>;}
