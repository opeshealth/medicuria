import {LabPageRoute,labPageTitle} from "../../../../components/lab/LabPageRoute";

/** The owner's laboratory drawing, page "qc": a plain-word address under the laboratory work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return labPageTitle("qc");}
export default function QualityControlPage(){return <LabPageRoute page="qc"/>;}
