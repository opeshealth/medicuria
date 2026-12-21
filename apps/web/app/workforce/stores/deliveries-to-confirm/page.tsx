import {ReceptionStockGate} from "../../../../components/stock-requests/ReceptionStockGate";
import {StockRequestQueue} from "../../../../components/stores/StockRequestQueue";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardDepartmentPage} from "../../../../lib/stock-requests/guard";

/** The owner's stock office drawing (7-stock-office.html), department requester page "Deliveries to confirm": the requester's own requests (scope=mine). */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Deliveries to confirm · Medicuria","Livraisons à confirmer · Medicuria");
export default async function DeliveriesToConfirmPage(){
 const {reception}=await guardDepartmentPage();
 return <ReceptionStockGate reception={reception}><StockRequestQueue view="deliveries"/></ReceptionStockGate>;
}
