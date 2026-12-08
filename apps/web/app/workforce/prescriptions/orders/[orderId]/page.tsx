import {PrescriptionDetail} from "../../../../../components/record-detail/PrescriptionDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One prescription: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Prescription",fr:"Prescription"});}
export default async function PrescriptionPage({params}:{params:Promise<{orderId:string}>}){
 const id=await guardRecordPage("prescription",(await params).orderId);
 return <PrescriptionDetail orderId={id}/>;
}
