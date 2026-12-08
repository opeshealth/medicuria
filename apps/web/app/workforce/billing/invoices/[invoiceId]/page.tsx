import {InvoiceDetail} from "../../../../../components/record-detail/BillingDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One invoice: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Invoice",fr:"Facture"});}
export default async function InvoicePage({params}:{params:Promise<{invoiceId:string}>}){
 const id=await guardRecordPage("invoice",(await params).invoiceId);
 return <InvoiceDetail invoiceId={id}/>;
}
