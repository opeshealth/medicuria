/**
 * Print purchase requisition: the paper version of one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the
 * list.
 */
import {redirect} from "next/navigation";
import {RequisitionPrint} from "../../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Print purchase requisition",fr:"Imprimer la demande d’achat"});}
export default async function Page({params}:{params:Promise<{itemId:string}>}){
 await guardStockArea("M21");
 const id=(await params).itemId;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))redirect("/workforce/procurement/purchase-requisitions");
 return <RequisitionPrint itemId={id}/>;
}
