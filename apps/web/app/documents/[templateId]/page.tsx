/** Preview of one document template. */
import {notFound} from "next/navigation";
import documentCatalog from "../../../../../registers/hospital-document-template-catalog-v1.json";
import fieldLibrary from "../../../../../registers/hospital-document-field-library.json";
import {resolveTemplate} from "../document-runtime.mjs";
import {DocumentRenderer} from "../DocumentRenderer";
import type {DocumentTemplate} from "../DocumentRenderer";

export const dynamic = "force-static";
export function generateStaticParams(){return documentCatalog.templates.map(t=>({templateId:t.id}));}
export function generateMetadata({params}: {params:Promise<{templateId:string}>}){
 return params.then(({templateId})=>({title:"Medicuria document preview · "+(documentCatalog.templates.find(t=>t.id===templateId)?.title??"Document not found"),robots:{index:false,follow:false}}));
}
export default async function HospitalDocumentTemplate({params}:{params:Promise<{templateId:string}>}){
 const {templateId}=await params;
 const template=documentCatalog.templates.find(t=>t.id===templateId);
 if(!template)notFound();
 const rendered=resolveTemplate(template,fieldLibrary.fieldGroups) as DocumentTemplate;
 return <DocumentRenderer template={rendered}/>;
}
