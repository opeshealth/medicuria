import {LabPageRoute,labPageTitle} from "../../../../components/lab/LabPageRoute";

/** The owner's laboratory drawing, page "reagents": a plain-word address under the laboratory work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return labPageTitle("reagents");}
export default function ReagentsAndInventoryPage(){return <LabPageRoute page="reagents"/>;}
