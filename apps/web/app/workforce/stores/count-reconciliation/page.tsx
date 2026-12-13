import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "count-reconciliation": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("count-reconciliation");}
export default function StockCountReconciliationPage(){return <StockPageRoute page="count-reconciliation"/>;}
