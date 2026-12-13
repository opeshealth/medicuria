import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "donations": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("donations");}
export default function StockDonationsPage(){return <StockPageRoute page="donations"/>;}
