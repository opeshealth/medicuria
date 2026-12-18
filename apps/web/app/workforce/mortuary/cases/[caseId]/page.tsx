import {MortuaryCaseDetail} from "../../../../../components/record-detail/MortuaryCaseDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";
import {RegisterRoute} from "../../../../../components/drawn-support/register/RegisterPage";

/**
 * One mortuary case: a readable address under its work area; the reference is checked before anything is read. It opens on the drawn record
 * page of the mortuary register (drawing 16); the full case record stays at ?classic=1.
 */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Mortuary case",fr:"Dossier mortuaire"});}
export default async function MortuaryCasePage({params,searchParams}:{params:Promise<{caseId:string}>;searchParams:Promise<{classic?:string}>}){
 const id=await guardRecordPage("mortuaryCase",(await params).caseId);
 if((await searchParams).classic==="1")return <MortuaryCaseDetail caseId={id}/>;
 return <RegisterRoute area="mortuary" id="register" recordKey={id}/>;
}
