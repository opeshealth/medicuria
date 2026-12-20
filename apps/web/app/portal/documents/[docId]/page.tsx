import documentCatalog from "../../../../../../registers/hospital-document-template-catalog-v1.json";
import {notFound} from "next/navigation";
import {BlankFormView} from "../../../../components/patient-portal/forms/BlankFormView";
import {M18_DOC_IDS,isM18DocId} from "../../../../lib/patient-portal/documents";
import {requestLanguage} from "../../../../lib/app-shell/request-language";

export const dynamicParams=false;
export function generateStaticParams(){return M18_DOC_IDS.map(docId=>({docId}));}
export async function generateMetadata({params}:{params:Promise<{docId:string}>}){
 const {docId}=await params;
 return {title:"Medicuria blank hospital form - "+(documentCatalog.templates.find(t=>t.id===docId)?.title??"Document"),robots:{index:false,follow:false}};
}
/** Public blank form: the form-specific paper only. The print release gate stays in lib/patient-portal/documents.ts
 * for other screens; this public page never shows its internal check list. */
export default async function Page({params,searchParams}:{params:Promise<{docId:string}>;searchParams:Promise<{lang?:string|string[]}>}){
 const {docId}=await params;
 if(!isM18DocId(docId))notFound();
 return <BlankFormView docId={docId} locale={await requestLanguage((await searchParams).lang)}/>;
}
