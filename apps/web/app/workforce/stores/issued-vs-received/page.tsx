import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "issued-vs-received": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("issued-vs-received");}
export default function StockIssuedVsReceivedPage(){return <StockPageRoute page="issued-vs-received"/>;}
