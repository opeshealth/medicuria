/** Print return note: the paper version of one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {OfficeDocPrint} from "../../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Print return note",fr:"Imprimer le bon de retour"});}
export default async function Page({params}:{params:Promise<{movementId:string}>}){
 await guardStockArea("M22");
 const id=decodeURIComponent((await params).movementId);
 if(!/^[A-Za-z0-9_.:/-]{1,160}$/.test(id))redirect("/workforce/stores/returns");
 return <OfficeDocPrint kind="RETURN_NOTE" docRef={id} backHref="/workforce/stores/returns"/>;
}
