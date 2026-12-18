import {LabPageRoute,labPageTitle} from "../../../../components/lab/LabPageRoute";

/** The owner's laboratory drawing, page "Sent out tests": a plain-word address under the laboratory work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return labPageTitle("sendout");}
export default function SentOutTestsPage(){return <LabPageRoute page="sendout"/>;}
