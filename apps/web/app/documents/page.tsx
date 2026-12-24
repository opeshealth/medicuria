/** Library of document templates. */
import catalog from "../../../../registers/hospital-document-template-catalog-v1.json";
import fieldLibrary from "../../../../registers/hospital-document-field-library.json";
import {DocumentCatalog} from "./DocumentCatalog";
export const dynamic = "force-static";
export default function HospitalDocumentLibrary(){return <DocumentCatalog items={catalog.templates} groupTitles={Object.fromEntries(Object.entries(fieldLibrary.fieldGroups).map(([key,group])=>[key,group.title]))}/>;}