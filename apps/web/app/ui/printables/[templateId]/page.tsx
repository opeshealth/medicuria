/** Preview of one printable document. */
import {notFound} from "next/navigation";
import {DOCUMENT_CATALOG,findPrintable} from "../registry";
import PrintablePreview from "../PrintablePreview";
// Made at each opening (see layout.tsx): the hospital's own name and seal stand on it.
export function generateStaticParams(){return DOCUMENT_CATALOG.map(d=>({templateId:d.id}));}
export async function generateMetadata({params}:{params:Promise<{templateId:string}>}){
 const {templateId}=await params;
 return {title:(findPrintable(templateId)?.en??"Document not found")+" · Medicuria",robots:{index:false,follow:false}};
}
export default async function DocumentTemplateRoute({params}:{params:Promise<{templateId:string}>}){
 const {templateId}=await params;
 const template=findPrintable(templateId);
 if(!template)notFound();
 return <PrintablePreview template={template}/>;
}
