import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "purchase-requisitions": a plain-word address under the procurement work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("purchase-requisitions");}
export default function StockPurchaseRequisitionsPage(){return <StockPageRoute page="purchase-requisitions"/>;}
