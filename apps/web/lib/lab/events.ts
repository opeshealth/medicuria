/**
 * Laboratory browser events and print addresses.
 * LAB_RESULTS_CHANGED is the laboratory's own event (audit W7-08): it says that verified or released results changed. Screens that show
 * laboratory-derived work (billing queues, dashboards) listen to it; the laboratory never fires another module's event.
 * The printed report is the hospital catalogue form P04 (Laboratory result report), bound to the order by its reference (audit W5-08).
 */
export const LAB_RESULTS_CHANGED="medicuria:lab-results-changed";
export const LAB_REPORT_PRINT_CODE="P04";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/** The catalogue printable of one order's released report; empty when the reference is not an order id. */
export function labPrintPath(orderId:string):string{
 return uuid.test(orderId)?"/workforce/printables/laboratory/laboratory-result-report?ref="+orderId.toLowerCase():"";
}
/** The catalogue form P03 (Specimen collection label) of one order's specimens; empty when the reference is not an order id. */
export function labLabelPath(orderId:string):string{
 return uuid.test(orderId)?"/workforce/printables/laboratory/specimen-collection-label?ref="+orderId.toLowerCase():"";
}
