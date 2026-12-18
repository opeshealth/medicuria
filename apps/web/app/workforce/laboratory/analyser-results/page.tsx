import {LabPageRoute,labPageTitle} from "../../../../components/lab/LabPageRoute";

/** The owner's laboratory drawing, page "Analyser results": a plain-word address under the laboratory work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return labPageTitle("analyser");}
export default function AnalyserResultsPage(){return <LabPageRoute page="analyser"/>;}
