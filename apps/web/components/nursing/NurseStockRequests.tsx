"use client";
/**
 * The nurse's "Stock requests" page (M22-S03), as drawn in 3-nurse.html: the department list with the
 * ten status tabs (All, Draft, Submitted, Approved, Picking, Issued, Part issued, Received,
 * Rejected, Cancelled), Needed by and Priority on every row, New request, and one request opened.
 *
 * Thin over the shared department stock-request client (lib/stock-requests/api.ts, record type
 * DEPT_REQUEST) and its shared pages (components/stock-requests): the list reads scope=mine for the
 * units this nurse belongs to, New request / Open / Edit draft / Confirm receipt / Cancel go to the
 * plain-word pages under /workforce/stock-requests, and every write (create, save draft, submit,
 * cancel, receipt) carries its command id and expected version through that client. The earlier
 * per-item STOCK_REQUEST records through /api/operations/proxy/M22/items are gone: the service now
 * holds one request with lines, states Draft through Received and Rejected, and real Needed-by and
 * Priority fields, so no drawn state is left saying it is not connected.
 */
import {StockRequestList} from "../stock-requests/StockRequestList";

export function NurseStockRequests(){
 return <div data-nurse-stock="" data-total-nurse-2=""><StockRequestList/></div>;
}
export default NurseStockRequests;
