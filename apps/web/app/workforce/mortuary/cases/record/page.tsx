import {RecordNotChosen} from "../../../../../components/record-detail/RecordNotChosen";
import {recordTitle} from "../../../../../components/record-detail/guard";

/** The plain address of one open record. A refresh brings the record back; opened without one, it points to the list. */
const TITLE={en:"Mortuary case",fr:"Dossier mortuaire"};
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle(TITLE);}
export default function Page(){return <RecordNotChosen kind="mortuaryCase" title={TITLE}/>;}
