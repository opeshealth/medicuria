/** Goods receipt: one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {GrnDetail} from "../../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Goods receipt",fr:"Bon de réception"});}
export default async function Page({params}:{params:Promise<{itemId:string;receiptRef:string}>}){
 await guardStockArea("M22");
const p = await params;
 const itemId = p.itemId, receiptRef = decodeURIComponent(p.receiptRef);
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId) || !/^[A-Za-z0-9_.:/-]{1,160}$/.test(receiptRef)) redirect("/workforce/stores/receiving-queue");
 return <GrnDetail itemId={itemId} receiptRef={receiptRef}/>;
}
