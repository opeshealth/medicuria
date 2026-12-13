import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "quality-complaints": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("quality-complaints");}
export default function StockQualityComplaintsPage(){return <StockPageRoute page="quality-complaints"/>;}
