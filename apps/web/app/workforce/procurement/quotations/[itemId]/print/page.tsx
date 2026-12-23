/**
 * Print request for quotation: the paper version of one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the
 * list.
 */
import {redirect} from "next/navigation";
import {RfqPrint} from "../../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Print request for quotation",fr:"Imprimer la demande de devis"});}
export default async function Page({params}:{params:Promise<{itemId:string}>}){
 await guardStockArea("M21");
 const id=(await params).itemId;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))redirect("/workforce/procurement/quotations");
 return <RfqPrint itemId={id}/>;
}
