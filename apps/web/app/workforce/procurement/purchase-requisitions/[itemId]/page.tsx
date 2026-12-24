/** Purchase requisition: one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {RequisitionDetail} from "../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Purchase requisition",fr:"Demande d'achat"});}
export default async function Page({params}:{params:Promise<{itemId:string}>}){
 await guardStockArea("M21");
 const id=(await params).itemId;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))redirect("/workforce/procurement/purchase-requisitions");
 return <RequisitionDetail itemId={id} kind="requisition"/>;
}
