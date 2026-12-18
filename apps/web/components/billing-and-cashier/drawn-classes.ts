/**
 * The old billing screens' CSS-module classes, each joined with the drawing's own class (1-cashier-billing-finance.html), so the screens
 * inside <Dw1> (ui.tsx Frame) take the drawn look while every module rule, and every screen and function, stays as it was.
 * Outside a .dw-1 wrapper (insurance, pharmacy, portal screens that share the module sheets) the drawing classes match nothing.
 */
import billingRaw from "./billing.module.css";
import drawnRaw from "./drawn.module.css";

type Sheet=Readonly<Record<string,string>>;
const join=(sheet:Sheet,map:Record<string,string>):Sheet=>{
 const out:Record<string,string>={...sheet};
 for(const [k,v] of Object.entries(map))out[k]=sheet[k]?sheet[k]+" "+v:v;
 return out;
};

/** billing.module.css → drawing classes. Left out on purpose (18 Dec audit), because the drawing class is a different kind of box and
 * showed a second border or padding: subCard (a card inside a card), field (one field, not the cx-fields grid), hint (helper text, not a
 * bordered note), cxHead (a muted line, not the page head), dialog (cx-panel adds 52px for a close button), picker (inputs, not a list). */
export const BILLING_TO_DRAWN:Record<string,string>={
 header:"cx-head",title:"cx-title",toolbar:"cx-acts",panel:"cx-card",previewCard:"cx-card",verifyCard:"cx-card",
 kpiRow:"cx-kpis",kpiCard:"cx-kpi",tabs:"cx-tabs",cxTabs:"cx-tabs",queueTabs:"cx-tabs",
 tableWrap:"cx-tbwrap",table:"list-rows cx-tb",searchInput:"cx-search",grid:"cx-grid2",splitGrid:"cx-split",
 totals:"cx-total",receipt:"cx-receipt",notice:"cx-note",
 badge:"badge",monoCode:"cx-code",
};
/** drawn.module.css → drawing classes. */
export const DRAWN_TO_DRAWN:Record<string,string>={
 head:"cx-head",bar:"cx-bar",card:"cx-card",kpis:"cx-kpis",kpi:"cx-kpi",grid:"cx-grid2",cols:"cx-cols",tabs:"cx-tabs",dtabs:"cx-tabs",
 chips:"cx-chips",search:"cx-search",searchAlone:"cx-search",list:"cx-list",pages:"cx-pages",note:"cx-note",dnote:"cx-note",
 kv:"cx-kv",lines:"cx-items",donut:"cx-donut",ring:"cx-ring",who:"cx-who",av:"cx-av",count:"cx-count",acts:"cx-acts",dempty:"cx-empty",
 doc:"cx-doc",pvStage:"pv-stage",pvPaper:"pv-paper",pvTag:"pv-tag",pvMark:"pv-mark",mcv:"mcv",mcvBar:"mcv-bar",shortcuts:"cx-quick",
};

export const billingStyles=join(billingRaw,BILLING_TO_DRAWN);
export const drawnStyles=join(drawnRaw,DRAWN_TO_DRAWN);
export default drawnStyles;
