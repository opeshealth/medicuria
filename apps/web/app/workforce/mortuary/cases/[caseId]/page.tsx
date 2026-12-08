import {MortuaryCaseDetail} from "../../../../../components/record-detail/MortuaryCaseDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One mortuary case: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Mortuary case",fr:"Dossier mortuaire"});}
export default async function MortuaryCasePage({params}:{params:Promise<{caseId:string}>}){
 const id=await guardRecordPage("mortuaryCase",(await params).caseId);
 return <MortuaryCaseDetail caseId={id}/>;
}
