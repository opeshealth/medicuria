import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "supplier-returns": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("supplier-returns");}
export default function StockSupplierReturnsPage(){return <StockPageRoute page="supplier-returns"/>;}
