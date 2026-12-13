import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "supplier-categories": a plain-word address under the procurement work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("supplier-categories");}
export default function StockSupplierCategoriesPage(){return <StockPageRoute page="supplier-categories"/>;}
