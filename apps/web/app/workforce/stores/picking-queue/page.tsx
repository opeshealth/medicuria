import {StockRequestQueue} from "../../../../components/stores/StockRequestQueue";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardStockArea} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "Picking queue". */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Picking queue · Medicuria","File de préparation · Medicuria");
export default async function PickingQueuePage(){
 await guardStockArea("M22");
 return <StockRequestQueue view="picking"/>;
}
