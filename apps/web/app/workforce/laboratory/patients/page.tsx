import {LabPageRoute,labPageTitle} from "../../../../components/lab/LabPageRoute";

/** The owner's laboratory drawing, page "patients": a plain-word address under the laboratory work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return labPageTitle("patients");}
export default function LabPatientsPage(){return <LabPageRoute page="patients"/>;}
