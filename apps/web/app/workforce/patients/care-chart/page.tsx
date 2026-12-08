import PatientCareChart from "../../../../components/care-chart/PatientCareChart";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Patient care chart · Medicuria","Dossier de soins du patient · Medicuria");
/** Everything given or done to one patient. The patient is handed over by the previous screen or chosen here; the address carries no identifier. */
export default function PatientCareChartPage(){return <PatientCareChart/>;}
