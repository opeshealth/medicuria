import {StockApprovalQueue} from "../../../../components/stores/StockApprovalQueue";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardStockArea} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "Approval queue". */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Approval queue · Medicuria","File des approbations · Medicuria");
export default async function ApprovalQueuePage(){
 await guardStockArea("M22");
 return <StockApprovalQueue/>;
}
