import {redirect} from "next/navigation";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {StockSpecRoute} from "./StockOfficePages";
import {StockLivePage,type LivePage} from "./StockLivePages";
import {PROCUREMENT_PAGES,STOCK_SPEC,type StockSpecPage} from "./stock-office-text";

/**
 * Server frame of a drawn stock office page (/workforce/stores/<words> or, for buying, /workforce/procurement/<words>): a session that cannot
 * open stores (or procurement) goes back to its own workspace with the plain refusal notice, as the stores screens do.
 */
/** Drawn pages with an existing stores read (see StockLivePages). */
const LIVE:readonly StockSpecPage[]=["reorder","batches-and-expiry","adjustments","stock-counts"];
export const areaOf=(page:StockSpecPage)=>(PROCUREMENT_PAGES as readonly string[]).includes(page)?"M21":"M22";
export async function stockPageTitle(page:StockSpecPage){
 const lang=await requestLanguage();
 return {title:STOCK_SPEC[page][lang==="fr"?"fr":"en"].title+" · Medicuria"};
}
export async function guardStockArea(area:"M21"|"M22"){
 const access=(await loadShellState()).statuses[area];
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
}
export async function StockPageRoute({page}:{page:StockSpecPage}){
 await guardStockArea(areaOf(page));
 return LIVE.includes(page)?<StockLivePage page={page as LivePage}/>:<StockSpecRoute page={page}/>;
}
