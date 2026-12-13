import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "issue-notes": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("issue-notes");}
export default function StockIssueNotesPage(){return <StockPageRoute page="issue-notes"/>;}
