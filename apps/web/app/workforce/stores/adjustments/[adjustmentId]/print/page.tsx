/** Print adjustment: the paper version of one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {OfficeDocPrint} from "../../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Print adjustment",fr:"Imprimer l’ajustement"});}
export default async function Page({params}:{params:Promise<{adjustmentId:string}>}){
 await guardStockArea("M22");
 const id=(await params).adjustmentId;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))redirect("/workforce/stores/adjustments");
 return <OfficeDocPrint kind="ADJUSTMENT" docRef={id} backHref="/workforce/stores/adjustments"/>;
}
