/** Address of the printable document library. */
import {DOCUMENT_CATALOG} from "./registry";
import PrintLibraryClient from "./PrintLibraryClient";
// Made at each opening (see layout.tsx): the hospital's own name and seal stand on it.
export default function HospitalDocumentLibraryPage(){return <PrintLibraryClient templates={DOCUMENT_CATALOG}/>;}
