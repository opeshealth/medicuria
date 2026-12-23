/** Print recall notice: the paper version of one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {OfficeDocPrint} from "../../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Print recall notice",fr:"Imprimer l’avis de rappel"});}
export default async function Page({params}:{params:Promise<{recallId:string}>}){
 await guardStockArea("M22");
 const id=(await params).recallId;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))redirect("/workforce/stores/recall-and-quarantine");
 return <OfficeDocPrint kind="RECALL_NOTICE" docRef={id} backHref="/workforce/stores/recall-and-quarantine"/>;
}
