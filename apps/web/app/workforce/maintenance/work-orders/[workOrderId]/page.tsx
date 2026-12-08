import {OperationsItemDetail} from "../../../../../components/record-detail/OperationsItemDetail";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One maintenance work order: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Maintenance work order",fr:"Ordre de maintenance"});}
export default async function WorkOrderPage({params}:{params:Promise<{workOrderId:string}>}){
 const id=await guardRecordPage("workOrder",(await params).workOrderId);
 return <OperationsItemDetail kind="workOrder" itemId={id}/>;
}
