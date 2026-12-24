import {OperationsItemDetail} from "../../../../../components/record-detail/OperationsItemDetail";
import {Stock360} from "../../../../../components/stock-office/Stock360";
import {ItemLifecycle} from "../../../../../components/stock-office/StockLifecycle";
import {loadShellState} from "../../../../../lib/app-shell/load-shell-state";
import {guardRecordPage,recordTitle} from "../../../../../components/record-detail/guard";

/** One stock item: a readable address under its work area; the reference is checked before anything is read. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Stock item",fr:"Article en stock"});}
export default async function StockItemPage({params}:{params:Promise<{itemId:string}>}){
 const id=await guardRecordPage("stockItem",(await params).itemId);
 return <><OperationsItemDetail kind="stockItem" itemId={id}/><ItemLifecycle itemId={id}/><Stock360 kind="item" itemId={id} money={(await loadShellState()).stockAccounts===true}/></>;
}
