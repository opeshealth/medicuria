import {OpeningStockPage} from "../../../../components/stores/opening-stock/OpeningStockPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardStockArea} from "../../../../components/stock-office/StockPageRoute";

/** Opening stock from Excel (owner, 28 December 2026): download the template, upload the filled file, check it, apply it. Desktop only. */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Opening stock from Excel · Medicuria","Stock d’ouverture depuis Excel · Medicuria");
export default async function OpeningStockRoute(){
 await guardStockArea("M22");
 return <OpeningStockPage/>;
}
