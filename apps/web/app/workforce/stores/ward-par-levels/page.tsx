import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "ward-par-levels": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("ward-par-levels");}
export default function StockWardParLevelsPage(){return <StockPageRoute page="ward-par-levels"/>;}
