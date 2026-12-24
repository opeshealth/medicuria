/**
 * The billing frame's and the document check's CSS-module classes, each joined with the drawing's own class (1-cashier-billing-finance.html),
 * so they take the drawn look inside <Dw1> (ui.tsx Frame). Outside a .dw-1 wrapper (the public check page) the drawing classes match nothing.
 */
import billingRaw from "./billing.module.css";

type Sheet=Readonly<Record<string,string>>;
const join=(sheet:Sheet,map:Record<string,string>):Sheet=>{
 const out:Record<string,string>={...sheet};
 for(const [k,v] of Object.entries(map))out[k]=sheet[k]?sheet[k]+" "+v:v;
 return out;
};
/** billing.module.css → drawing classes. A class is left out when the drawing's is a different kind of box: subCard (a card inside a card),
 * field (one field, not the cx-fields grid), hint (helper text, not a bordered note), dialog (cx-panel adds 52px for a close button). */
export const BILLING_TO_DRAWN:Record<string,string>={
 toolbar:"cx-acts",panel:"cx-card",verifyCard:"cx-card",grid:"cx-grid2",notice:"cx-note",badge:"badge",monoCode:"cx-code",
};
export const billingStyles=join(billingRaw,BILLING_TO_DRAWN);
