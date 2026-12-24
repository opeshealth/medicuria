"use strict";
// SYNTHETIC-DATA ONLY. An outpatient pays before the sample, the scan and the medicine. The browser tests and the set-up scripts pay here and nowhere else:
//   takePayment        on the cashier desk, as the cashier does it;
//   payThroughBilling  through the same web routes as that desk, for a script without a browser;
//   afterPayment       gives a service, and when it is held for its payment, pays and gives it again.
// Nothing is switched off and nothing is written to a database: a patient who pays later is served at once, everybody else pays first.
const { randomUUID } = require("node:crypto");
const BILL = "/api/billing-and-cashier/proxy/", DESK = "/workforce/billing/cashier-payment";
const HELD = ["payment_required", "payment_price_missing"];
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The code when an answer's body says that the service waits for its payment, otherwise "". */
function heldForPayment(body) {
  const code = String(body?.code || body?.error || "");
  return HELD.includes(code) ? code : "";
}

/** On the open cashier desk: the first bill of this patient, paid in full in cash. Returns the amount, or "" when the desk shows no bill of the patient. */
async function takePayment(page, given, wait = 8000) {
  await page.locator(".cx-list").first().waitFor({ timeout: 30000 });
  await page.getByLabel("Search this list").first().fill(given);
  const row = page.locator(".cx-list tbody tr[data-row]").filter({ hasText: new RegExp(given, "i") }).first();
  if (!await row.waitFor({ timeout: wait }).then(() => true, () => false)) return "";
  await row.click();
  const panel = page.locator("aside.cx-panel");
  await panel.getByRole("button", { name: "Take payment", exact: true }).first().click({ timeout: 15000 });
  await panel.locator("#f_how").selectOption("CASH");
  const amount = await panel.locator("#f_amt").inputValue();
  if (!/[1-9]/.test(amount)) throw new Error(`the amount to pay is "${amount}"`);
  await panel.locator("#f_got").fill(amount);
  const sent = page.waitForResponse(r => r.request().method() === "POST" && /\/payments$/.test(new URL(r.url()).pathname), { timeout: 45000 });
  sent.catch(() => {});
  await panel.getByRole("button", { name: "Record payment and print receipt" }).click({ timeout: 15000 });
  const answer = await sent.catch(() => { throw new Error("recording the payment sent nothing"); });
  const body = await answer.json().catch(() => ({}));
  if (!answer.ok()) throw new Error(`the payment was refused: ${answer.status()} ${body.code || body.error || ""}`);
  if (body.status !== "CONFIRMED") throw new Error(`the payment is ${body.status}`);
  return amount;
}

/** `cashier`: a signed-in session with get(path) and post(path, body, headers), as signIn of demo-session.mjs gives. Pays every bill the patient has now; returns the amounts. */
async function payThroughBilling(cashier, patientId) {
  const done = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data ?? "").slice(0, 160)}`); return r.data; };
  const send = async (path, body, what) => done(await cashier.post(BILL + path, body, { "idempotency-key": randomUUID() }), what);
  const bills = [];
  for (let offset = 0, total = 1; offset < total; offset += 200) {
    const list = done(await cashier.get(`${BILL}worklists/unpaid?limit=200&offset=${offset}`), "the list of unpaid bills");
    total = Number(list.total) || 0;
    bills.push(...(list.items || []).filter(b => String(b.patientRef).toLowerCase() === String(patientId).toLowerCase() && Number(b.patientDueMinor) > 0));
  }
  if (!bills.length) return [];
  const shifts = done(await cashier.get(BILL + "shifts?status=OPEN"), "the cashier's shift");
  if (!shifts.some(s => s.mine !== false)) await send("shifts", { currency: bills[0].currency, openingFloatMinor: 0 }, "opening the shift");
  const paid = [];
  for (const b of bills) {
    const due = Number(b.patientDueMinor);
    const invoiceId = b.invoiceId || (await send(`accounts/${b.accountId}/payable-invoice`, { expectedMinor: due }, "the invoice")).invoiceId;
    const p = await send("payments", { invoiceId, tenderCode: "CASH", amountMinor: due, receivedMinor: due, businessKey: `SYN-PAY-${invoiceId}` }, "the payment");
    if (p.status !== "CONFIRMED") throw new Error(`the payment is ${p.status}`);
    paid.push(due);
  }
  return paid;
}

/**
 * `give` asks for the service and returns its answer ({ok, status, data}). Held for the payment: the bill is waited for (it reaches the cashier by a hand-off),
 * paid, and the service asked for again. Returns {answer, held: the first refusal or "", paid: [amounts]}; any other refusal is returned as it is.
 */
async function afterPayment(give, cashier, patientId, seconds = 120) {
  const paid = [], end = Date.now() + seconds * 1000;
  let answer = await give();
  const held = heldForPayment(answer.data);
  while (heldForPayment(answer.data) && Date.now() < end) {
    paid.push(...await payThroughBilling(cashier, patientId));
    await sleep(2000);
    answer = await give();
  }
  return { answer, held, paid };
}
module.exports = { DESK, heldForPayment, takePayment, payThroughBilling, afterPayment };
