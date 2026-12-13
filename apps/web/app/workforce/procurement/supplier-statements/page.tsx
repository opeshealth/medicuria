import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "supplier-statements": a plain-word address under the procurement work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("supplier-statements");}
export default function StockSupplierStatementsPage(){return <StockPageRoute page="supplier-statements"/>;}
