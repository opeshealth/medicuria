import {notFound} from "next/navigation";
import documentCatalog from "../../../../../../registers/hospital-document-template-catalog-v1.json";
import fieldLibrary from "../../../../../../registers/hospital-document-field-library.json";
import {resolveTemplate} from "../../../documents/document-runtime.mjs";
import type {DocumentTemplate} from "../../../documents/DocumentRenderer";
import {BoundDocument} from "../../../../components/print-bound/BoundDocument";
import {BOUND_CODES,isBoundCode} from "../../../../lib/print-bound/bindings";
export function generateStaticParams(){return BOUND_CODES.map(code=>({code}));}
export async function generateMetadata({params}:{params:Promise<{code:string}>}){
 const {code}=await params;
 return {title:(documentCatalog.templates.find(t=>t.id===code)?.title??"Document preview")+" | Medicuria",robots:{index:false,follow:false}};
}
/** Authorization stays in each source BFF; this page holds no data of its own. */
export default async function BoundPrintable({params,searchParams}:{params:Promise<{code:string}>;searchParams:Promise<{ref?:string|string[]}>}){
 const {code}=await params;const {ref}=await searchParams;
 if(!isBoundCode(code))notFound();
 const raw=documentCatalog.templates.find(x=>x.id===code);
 if(!raw)notFound();
 return <BoundDocument code={code} tpl={resolveTemplate(raw,fieldLibrary.fieldGroups) as DocumentTemplate} reference={typeof ref==="string"?ref:null}/>;
}
