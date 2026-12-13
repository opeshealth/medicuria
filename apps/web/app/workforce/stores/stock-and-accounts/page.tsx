import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "stock-and-accounts": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("stock-and-accounts");}
export default function StockStockAndAccountsPage(){return <StockPageRoute page="stock-and-accounts"/>;}
