import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "invoice-matching": a plain-word address under the procurement work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("invoice-matching");}
export default function StockInvoiceMatchingPage(){return <StockPageRoute page="invoice-matching"/>;}
