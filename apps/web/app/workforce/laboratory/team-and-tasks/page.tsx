import {LabPageRoute,labPageTitle} from "../../../../components/lab/LabPageRoute";

/** The owner's laboratory drawing, page "team": a plain-word address under the laboratory work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return labPageTitle("team");}
export default function TeamAndTasksPage(){return <LabPageRoute page="team"/>;}
