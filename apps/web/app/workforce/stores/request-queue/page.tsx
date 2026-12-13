import {StockRequestQueue} from "../../../../components/stores/StockRequestQueue";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardStockArea} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "Request queue". */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Request queue · Medicuria","File des demandes · Medicuria");
export default async function RequestQueuePage(){
 await guardStockArea("M22");
 return <StockRequestQueue view="request"/>;
}
