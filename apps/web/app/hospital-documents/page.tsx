import {documentPath,printablePath} from "../../lib/app-shell/public-page-routes.mjs";
import enhanced from "../../../../registers/hospital-document-template-catalog-v1.json";
import {DOCUMENT_CATALOG} from "../ui/printables/registry";
import UnifiedHospitalDocuments from "./UnifiedHospitalDocuments";
import fieldLibrary from "../../../../registers/hospital-document-field-library.json";
import type {UnifiedDocumentItem} from "./UnifiedHospitalDocuments";
import printFr from "../../components/print-marks/print-fr.json";

/** The French title of a catalogue template: its own, when it really differs from the English, else the reviewed print translation; empty when neither exists. */
function frenchTitle(en:string,fr:string|undefined):string{
 if(fr&&fr!==en)return fr;
 return (printFr as Record<string,string>)[en]??"";
}

/**
 * Joins the structured forms and the printed samples into one list by document id, so a document that exists in both is shown once with both sources.
 */
function buildCombinedItems():UnifiedDocumentItem[]{
 const groups:Record<string,{title:string;fields:readonly unknown[]}>=fieldLibrary.fieldGroups;
 const byId=new Map<string,UnifiedDocumentItem>();
 for(const t of DOCUMENT_CATALOG){
  byId.set(t.id,{
   id:t.id,title:t.en,titleFr:t.fr,module:t.module,department:t.domainEn,
   kind:t.kind,sources:["structured-form"],
   href:printablePath(t.id),canonical:t.canonical,
   fields:t.sections.reduce((sum,s)=>sum+s.fields.length,0)
  });
 }
 for(const t of enhanced.templates){
  const link=documentPath(t.id);
  const match=byId.get(t.id);
  if(match){
   byId.set(t.id,{...match,sources:["structured-form","pdf-sample"],alternateHref:link});
  }else{
   byId.set(t.id,{
    id:t.id,title:t.title,titleFr:frenchTitle(t.title,t.titleFr),module:t.module,department:t.department,
    kind:t.kind,
    sources:["pdf-sample"],href:link,
    canonical:Boolean(t.canonicalPrintCode),fields:t.groupKeys.reduce((count,key)=>count+(groups[key]?.fields.length??0),0)
   });
  }
 }
 return [...byId.values()];
}
export const dynamic = "force-static";
export default function UnifiedHospitalDocumentCatalogue(){
 return <UnifiedHospitalDocuments items={buildCombinedItems()}/>;
}
