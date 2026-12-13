import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "audit-trail": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("audit-trail");}
export default function StockAuditTrailPage(){return <StockPageRoute page="audit-trail"/>;}
