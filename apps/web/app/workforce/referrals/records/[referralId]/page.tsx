import {ReferralDetail} from "../../../../../components/record-detail/ReferralDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One referral: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Referral",fr:"Référence"});}
export default async function ReferralPage({params}:{params:Promise<{referralId:string}>}){
 const id=await guardRecordPage("referral",(await params).referralId);
 return <ReferralDetail referralId={id}/>;
}
