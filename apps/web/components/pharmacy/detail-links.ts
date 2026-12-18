import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";

/**
 * The two pharmacy record pages of the owner's drawing (FINAL-pharmacy-v2, 13 December 2026). They open inside the screens the
 * pharmacist already has, so no new screen, menu entry or permission is needed: one prescription on the dispensing queue
 * (`?order=`), one medicine on medication stock and expiry (`?medicine=`). The reference is checked before anything is read.
 */
const ORDER=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MEDICINE=/^[A-Za-z0-9._-]{1,64}$/;
export const validOrderRef=(v:unknown):v is string=>typeof v==="string"&&ORDER.test(v);
export const validMedicineRef=(v:unknown):v is string=>typeof v==="string"&&MEDICINE.test(v)&&!v.includes("..");
/** The prescription detail page of one pharmacy order, or undefined when the reference is not a valid order reference. */
export function prescriptionHref(orderRef:unknown):string|undefined{
 return validOrderRef(orderRef)?screenPath("M13-S01")+"?order="+orderRef.toLowerCase():undefined;
}
/** The drug detail page of one medicine (its formulary entry reference or product code), or undefined when it is not valid. */
export function medicineHref(productCode:unknown):string|undefined{
 return validMedicineRef(productCode)?screenPath("M13-S06")+"?medicine="+encodeURIComponent(productCode):undefined;
}
/**
 * The stock pages of the drawing (5-pharmacy.html, 13 December 2026): the expiry list, out of stock and the stock count open on
 * medication stock and expiry (`?view=`), one batch's expiry page there too (`?batch=`), and the interaction list on the clinical
 * release review, where the pharmacist meets interaction findings (`?view=interactions`). Again no new screen or permission.
 */
export type StockView="expiry"|"out"|"count";
const STOCK_VIEWS:readonly string[]=["expiry","out","count"];
export const validStockView=(v:unknown):v is StockView=>typeof v==="string"&&STOCK_VIEWS.includes(v);
export const validBatchRef=validOrderRef;
export function stockViewHref(view:StockView):string{return screenPath("M13-S06")+"?view="+view;}
/** The expiry page of one batch, or undefined when the reference is not a valid batch id. */
export function batchHref(batchId:unknown):string|undefined{
 return validBatchRef(batchId)?screenPath("M13-S06")+"?batch="+batchId.toLowerCase():undefined;
}
export function interactionListHref():string{return screenPath("M13-S03")+"?view=interactions";}

/** The supplier profile page of the drawing (opened from a medicine or batch), or undefined when the reference is not valid. */
export function supplierHref(supplierRef:unknown):string|undefined{
 return validMedicineRef(supplierRef)?screenPath("M22-S01")+"?supplier="+encodeURIComponent(supplierRef):undefined;
}
