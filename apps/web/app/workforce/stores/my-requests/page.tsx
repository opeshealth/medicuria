import {ReceptionStockGate} from "../../../../components/stock-requests/ReceptionStockGate";
import {StockRequestQueue} from "../../../../components/stores/StockRequestQueue";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardDepartmentPage} from "../../../../lib/stock-requests/guard";

/** The owner's stock office drawing (7-stock-office.html), department requester page "My requests": the requester's own requests (scope=mine). */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("My requests · Medicuria","Mes demandes · Medicuria");
export default async function MyRequestsPage(){
 const {reception}=await guardDepartmentPage();
 return <ReceptionStockGate reception={reception}><StockRequestQueue view="mine"/></ReceptionStockGate>;
}
