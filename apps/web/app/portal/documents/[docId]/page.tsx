import {notFound} from "next/navigation";
import {M18DocumentView} from "../../../../components/m18/M18DocumentView";
import {M18_DOC_IDS,isM18DocId,parseLocale} from "../../../../lib/m18/documents";

export const dynamicParams=false;
export function generateStaticParams(){return M18_DOC_IDS.map(docId=>({docId}));}
export async function generateMetadata({params}:{params:Promise<{docId:string}>}){
 const {docId}=await params;
 return {title:"SYNQORIA patient document sample - "+docId,robots:{index:false,follow:false}};
}
export default async function Page({params,searchParams}:{params:Promise<{docId:string}>;searchParams:Promise<{lang?:string|string[]}>}){
 const {docId}=await params;
 if(!isM18DocId(docId))notFound();
 return <M18DocumentView docId={docId} locale={parseLocale((await searchParams).lang)}/>;
}
