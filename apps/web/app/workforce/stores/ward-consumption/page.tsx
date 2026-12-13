import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "ward-consumption": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("ward-consumption");}
export default function StockWardConsumptionPage(){return <StockPageRoute page="ward-consumption"/>;}
