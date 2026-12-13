import {LabPageRoute,labPageTitle} from "../../../../components/lab/LabPageRoute";

/** The owner's laboratory drawing, page "reports": a plain-word address under the laboratory work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return labPageTitle("reports");}
export default function ReportsPage(){return <LabPageRoute page="reports"/>;}
