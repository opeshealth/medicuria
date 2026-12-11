import documentCatalog from "../../../../../../registers/hospital-document-template-catalog-v1.json";
import {notFound} from "next/navigation";
import {M18DocumentView} from "../../../../components/patient-portal/M18DocumentView";
import {M18_DOC_IDS,isM18DocId} from "../../../../lib/patient-portal/documents";
import {requestLanguage} from "../../../../lib/app-shell/request-language";

export const dynamicParams=false;
export function generateStaticParams(){return M18_DOC_IDS.map(docId=>({docId}));}
export async function generateMetadata({params}:{params:Promise<{docId:string}>}){
 const {docId}=await params;
 return {title:"Medicuria patient document sample - "+(documentCatalog.templates.find(t=>t.id===docId)?.title??"Document"),robots:{index:false,follow:false}};
}
export default async function Page({params,searchParams}:{params:Promise<{docId:string}>;searchParams:Promise<{lang?:string|string[]}>}){
 const {docId}=await params;
 if(!isM18DocId(docId))notFound();
 return <M18DocumentView docId={docId} locale={await requestLanguage((await searchParams).lang)}/>;
}
