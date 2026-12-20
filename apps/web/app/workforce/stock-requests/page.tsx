import {ReceptionStockGate} from "../../../components/stock-requests/ReceptionStockGate";
import {StockRequestList} from "../../../components/stock-requests/StockRequestList";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {guardDepartmentPage} from "../../../lib/stock-requests/guard";

/** Department stock requests (drawings 1 to 6, "Stock requests"): the requests of the person's units, by status. */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Stock requests · Medicuria","Demandes de stock · Medicuria");
export default async function StockRequestsPage(){
 const {reception}=await guardDepartmentPage();
 return <ReceptionStockGate reception={reception}><StockRequestList/></ReceptionStockGate>;
}
