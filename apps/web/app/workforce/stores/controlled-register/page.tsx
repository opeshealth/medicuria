import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "controlled-register": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("controlled-register");}
export default function StockControlledRegisterPage(){return <StockPageRoute page="controlled-register"/>;}
