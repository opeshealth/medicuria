import {redirect} from "next/navigation";
import {billingTabPath} from "../../../../lib/app-shell/workforce-routes.mjs";

/** /workforce/billing/payments (a list address next to the one-record pages) opened the home (W4, 18 Dec): it opens the drawn Receipts & refunds page. */
export default function BillingPaymentsList(){redirect(billingTabPath("S05"));}
