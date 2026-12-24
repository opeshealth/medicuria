/** Batch record: one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {BatchDetail} from "../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Batch record",fr:"Fiche de lot"});}
export default async function Page({params}:{params:Promise<{lot:string}>}){
 await guardStockArea("M22");
 const lot=decodeURIComponent((await params).lot);
 if(!/^[A-Za-z0-9_.:/-]{1,160}$/.test(lot))redirect("/workforce/stores/batch-trace");
 return <BatchDetail lot={lot}/>;
}
