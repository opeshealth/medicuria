import {redirect} from "next/navigation";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {StockSpecRoute} from "./StockOfficePages";
import {StockLivePage,type LivePage} from "./StockLivePages";
import {StockDrawnPage} from "./StockDrawnPages";
import {PrintListLink} from "../print-lists/PrintListLink";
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
 const lists=PRINTS[page];
 return <>{pageOf(page)}{/* After the page: the drawn head stays first. */}{!!lists&&<div style={{display:"flex",flexWrap:"wrap",justifyContent:"flex-end",gap:8,padding:"8px 0"}}>{lists.map(([id,...label])=><PrintListLink key={id} list={id} label={label}/>)}</div>}</>;
}
function pageOf(page:StockSpecPage){
 if(LIVE.includes(page))return <StockLivePage page={page as LivePage}/>;
 // Every other drawn page whose service exists (StockDrawnPages: office reads, department
 // requests for issue notes/issued-vs-received, reports documents, settings, period close).
 // Pages with no service entry keep the honest drawn SpecPage.
 return DRAWN.includes(page)?<StockDrawnPage page={page}/>:<StockSpecRoute page={page}/>;
}
const DRAWN:readonly StockSpecPage[]=["issue-notes","ward-par-levels","transfers","returns","loans-and-consignment","items","stores-and-bins","cold-chain","kits","receiving-queue","suppliers","supplier-returns","donations","recall-and-quarantine","disposal","quality-complaints","store-inspections","count-reconciliation","issued-vs-received","controlled-register","batch-trace","reports","purchase-requisitions","purchase-orders","supplier-categories","stock-ledger","period-close","three-way-match","ward-consumption","supplier-statements","stock-and-accounts","settings","quotations","invoice-matching","contracts","budgets","audit-trail"];
/** The lists of each page on the letterhead (components/print-lists/lists/stores.ts). */
const PRINTS:Partial<Record<StockSpecPage,[string,string,string][]>>={
 items:[["stock","Print all stock","Imprimer tout le stock"],["stock-catalogue","Print item catalogue","Imprimer le catalogue"]],
 "batches-and-expiry":[["stock-batches","Print stock by batch","Imprimer le stock par lot"],["stock-expiry","Print expiring stock","Imprimer les péremptions"]],
 "stock-counts":[["stock-count-sheet","Print count sheet","Imprimer la feuille d’inventaire"]],
 "stores-and-bins":[["stock-locations","Print stores and shelves","Imprimer les magasins et rayons"]],
 "stock-ledger":[["stock-movements","Print stock movements","Imprimer les mouvements"]],
 "receiving-queue":[["goods-received","Print goods received","Imprimer les réceptions"]],
 reorder:[["stock-low","Print what to reorder","Imprimer les articles à commander"]],
 suppliers:[["suppliers","Print suppliers","Imprimer les fournisseurs"]],
 "purchase-orders":[["purchase-orders-open","Print open orders","Imprimer les commandes en cours"]],
};
