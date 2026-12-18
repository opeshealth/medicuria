import {redirect} from "next/navigation";
import {billingTabPath} from "../../../../lib/app-shell/workforce-routes.mjs";

/** /workforce/billing/invoices (a list address next to the one-record pages) opened the home (W4, 18 Dec): it opens the drawn Invoices page. */
export default function BillingInvoicesList(){redirect(billingTabPath("S03"));}
