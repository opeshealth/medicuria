/** Address of the printable document library. */
import {DOCUMENT_CATALOG} from "./registry";
import PrintLibraryClient from "./PrintLibraryClient";
export const dynamic = "force-static";
export default function HospitalDocumentLibraryPage(){return <PrintLibraryClient templates={DOCUMENT_CATALOG}/>;}
