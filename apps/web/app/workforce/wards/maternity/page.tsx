import {MaternityDrawn} from "../../../../components/wards-maternity/MaternityDrawn";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Maternity · Medicuria","Maternité · Medicuria");
/** The drawn maternity screens (14-wards-maternity.html): antenatal care, labour ward beds, births and newborns.
 *  A plain-word address under the wards work area; the ward board itself stays at /workforce/wards/<ward>. */
export default function MaternityRoute(){return <MaternityDrawn/>;}
