import {PaymentDetail} from "../../../../../components/record-detail/BillingDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One payment: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Payment",fr:"Paiement"});}
export default async function PaymentPage({params}:{params:Promise<{paymentId:string}>}){
 const id=await guardRecordPage("payment",(await params).paymentId);
 return <PaymentDetail paymentId={id}/>;
}
