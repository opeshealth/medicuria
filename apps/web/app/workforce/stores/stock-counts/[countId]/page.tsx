/** Count sheet: one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {CountDetail} from "../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Count sheet",fr:"Feuille de comptage"});}
export default async function Page({params}:{params:Promise<{countId:string}>}){
 await guardStockArea("M22");
 const id=(await params).countId;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))redirect("/workforce/stores/stock-counts");
 return <CountDetail countId={id}/>;
}
