/** Issue note: one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {IssueNotePrint} from "../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Issue note",fr:"Bon de sortie"});}
export default async function Page({params}:{params:Promise<{referenceCode:string}>}){
 await guardStockArea("M22");
 const ref=decodeURIComponent((await params).referenceCode);
 if(!/^[A-Za-z0-9_.:/-]{1,160}$/.test(ref))redirect("/workforce/stores/issue-notes");
 return <IssueNotePrint referenceCode={ref}/>;
}
