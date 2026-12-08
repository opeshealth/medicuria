import {LabOrderDetail} from "../../../../../components/record-detail/LabOrderDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One laboratory order: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Laboratory order",fr:"Demande de laboratoire"});}
export default async function LabOrderPage({params}:{params:Promise<{orderId:string}>}){
 const id=await guardRecordPage("labOrder",(await params).orderId);
 return <LabOrderDetail orderId={id}/>;
}
