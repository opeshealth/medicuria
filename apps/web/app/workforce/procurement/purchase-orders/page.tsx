import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "purchase-orders": a plain-word address under the procurement work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("purchase-orders");}
export default function StockPurchaseOrdersPage(){return <StockPageRoute page="purchase-orders"/>;}
