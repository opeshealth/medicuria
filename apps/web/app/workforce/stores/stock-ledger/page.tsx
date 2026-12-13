import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "stock-ledger": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("stock-ledger");}
export default function StockStockLedgerPage(){return <StockPageRoute page="stock-ledger"/>;}
