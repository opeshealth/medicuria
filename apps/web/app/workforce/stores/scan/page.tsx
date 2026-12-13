import {StockScan} from "../../../../components/stock-office/StockOfficePages";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardStockArea} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "Scan". */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Scan · Medicuria","Scanner · Medicuria");
export default async function StockScanPage(){
 await guardStockArea("M22");
 return <StockScan/>;
}
