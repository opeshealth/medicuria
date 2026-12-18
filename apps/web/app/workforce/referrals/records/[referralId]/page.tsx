import {ReferralDetail} from "../../../../../components/record-detail/ReferralDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";
import {RegisterRoute} from "../../../../../components/drawn-support/register/RegisterPage";

/**
 * One referral: a readable address under its work area; the reference is checked before anything is read. It opens on the drawn record page of
 * the referral worklist (drawing 17); the full referral record stays at ?classic=1.
 */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Referral",fr:"Référence"});}
export default async function ReferralPage({params,searchParams}:{params:Promise<{referralId:string}>;searchParams:Promise<{classic?:string}>}){
 const id=await guardRecordPage("referral",(await params).referralId);
 if((await searchParams).classic==="1")return <ReferralDetail referralId={id}/>;
 return <RegisterRoute area="referrals" id="rworklist" recordKey={id}/>;
}
