import {RecordNotChosen} from "../../../../../components/record-detail/RecordNotChosen";
import {recordTitle} from "../../../../../components/record-detail/guard";

/** The plain address of one open record. A refresh brings the record back; opened without one, it points to the list. */
const TITLE={en:"Laboratory order",fr:"Demande de laboratoire"};
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle(TITLE);}
export default function Page(){return <RecordNotChosen kind="labOrder" title={TITLE}/>;}
