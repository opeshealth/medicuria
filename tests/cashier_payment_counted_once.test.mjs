// A payment whose answer was lost is counted once, also after the page was loaded again or the form closed; a real second part payment is never blocked.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {paymentIntent, paymentUnanswered} from "../apps/web/lib/billing-and-cashier/money-intent.ts";

const tab = () => {
  const m = new Map();
  return {m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); }};
};
const LOST = {ok: false, kind: "unavailable", code: "billing_unavailable"};
const BILL = "7d0c5f0a-1111-4222-8333-444455556666";
/** The service as CashierService works: one payment for each business key, each part of a payment in two ways under its own key. */
const service = () => {
  const paid = new Map();
  const one = (key, tender, amount) => {
    const had = paid.get(key);
    if (had && (had.tender !== tender || had.amount !== amount)) return {ok: false, kind: "conflict", code: "idempotency_collision"};
    if (!had) paid.set(key, {tender, amount});
    return {ok: true};
  };
  return {paid, pay: one, total: () => [...paid.values()].reduce((s, p) => s + p.amount, 0),
    /** stop: the service stops after that part. usedNumber: the transfer number is refused. */
    batch: (key, legs, {stop = 0, usedNumber = false} = {}) => {
      if (usedNumber && !paid.has(key + "#2")) return {ok: false, kind: "conflict", code: "external_ref_reused"};
      for (let i = 0; i < legs.length; i++) {
        const r = one(key + "#" + (i + 1), ...legs[i]);
        if (!r.ok) return r;
        if (stop === i + 1) return LOST;
      }
      return {ok: true};
    }};
};
const press = (s, p, send, lost = false) => { const once = paymentIntent(p, s); const r = send(once.key); once.answered(lost ? LOST : r); return {...once, r}; };
const cash = (amountMinor) => ({bill: BILL, ways: ["CASH"], amountMinor});
const two = (amountMinor) => ({bill: BILL, ways: ["CASH", "MOMO"], amountMinor});

test("a part payment whose answer was lost keeps its key after a reload, and is counted once", () => {
  const s = tab(), h = service(), send = (k) => h.pay(k, "CASH", 4000);
  assert.equal(paymentUnanswered(cash(4000), s), false);
  const first = press(s, cash(4000), send, true);
  assert.equal(paymentUnanswered(cash(4000), s), true, "the form warns before the button is pressed");
  const second = press(s, cash(4000), send);
  assert.equal(second.key, first.key);
  assert.equal(second.again, true);
  assert.equal(h.total(), 4000);
  // Now it is known as recorded: a real second part of the same amount is a new payment.
  assert.equal(paymentUnanswered(cash(4000), s), false);
  const third = press(s, cash(4000), send);
  assert.notEqual(third.key, first.key);
  assert.equal(third.again, false);
  assert.equal(h.total(), 8000);
});

test("another amount, way to pay or bill has its own key", () => {
  const s = tab(), key = paymentIntent(cash(4000), s).key;
  for (const p of [cash(5000), {...cash(4000), ways: ["MOMO"]}, {...cash(4000), bill: BILL.replace("7d", "8e")}, two(4000)]) {
    assert.equal(paymentUnanswered(p, s), false);
    assert.notEqual(paymentIntent(p, s).key, key);
  }
});

test("a first try that was refused, or never left the computer, is no unanswered payment", () => {
  for (const r of [{ok: false, kind: "conflict", code: "amount_exceeds_balance"}, {ok: false, kind: "forbidden", code: "capability_denied"}, {ok: false, kind: "offline", code: "offline"}]) {
    const s = tab();
    paymentIntent(cash(4000), s).answered(r);
    assert.equal(paymentUnanswered(cash(4000), s), false, r.code);
  }
});

test("two ways: the first answer is lost after both parts were recorded", () => {
  const s = tab(), h = service(), send = (k) => h.batch(k, [["CASH", 3000], ["MOMO", 2000]]);
  const first = press(s, two(5000), send, true), second = press(s, two(5000), send);
  assert.equal(second.key, first.key);
  assert.equal(second.r.ok, true);
  assert.equal(h.paid.size, 2);
  assert.equal(h.total(), 5000);
});

test("two ways: the answer is lost after the cash part only; the transfer is added, the cash is not taken again", () => {
  const s = tab(), h = service(), legs = [["CASH", 3000], ["MOMO", 2000]];
  press(s, two(5000), (k) => h.batch(k, legs, {stop: 1}));
  assert.equal(h.total(), 3000);
  press(s, two(5000), (k) => h.batch(k, legs));
  assert.equal(h.paid.size, 2);
  assert.equal(h.total(), 5000);
});

test("two ways: the second answer is lost as well, then a number is refused; the key stays until the payment is known", () => {
  const s = tab(), h = service(), legs = [["CASH", 3000], ["MOMO", 2000]];
  const first = press(s, two(5000), (k) => h.batch(k, legs, {stop: 1}));
  const second = press(s, two(5000), (k) => h.batch(k, legs, {stop: 1}));
  const refused = press(s, two(5000), (k) => h.batch(k, legs, {usedNumber: true}));
  assert.equal(refused.r.ok, false);
  const last = press(s, two(5000), (k) => h.batch(k, legs));
  assert.deepEqual([second.key, refused.key, last.key], [first.key, first.key, first.key]);
  assert.equal(h.total(), 5000);
  assert.equal(paymentUnanswered(two(5000), s), false);
});

test("two ways: another split after a lost answer is refused, never added", () => {
  const s = tab(), h = service();
  press(s, two(5000), (k) => h.batch(k, [["CASH", 3000], ["MOMO", 2000]]), true);
  const other = press(s, two(5000), (k) => h.batch(k, [["CASH", 1000], ["MOMO", 4000]]));
  assert.equal(other.r.code, "idempotency_collision");
  assert.equal(h.total(), 5000);
  assert.equal(paymentUnanswered(two(5000), s), false, "the cashier was told to look in Receipts; the next payment is a new one");
});

test("the tab keeps a random key and a time, nothing about the bill or the money", () => {
  const s = tab();
  paymentIntent({bill: BILL, ways: ["CASH", "MOMO"], amountMinor: 987654}, s);
  const [[name, value]] = [...s.m];
  for (const part of [BILL, "987654", "CASH", "MOMO"]) assert.equal((name + value).includes(part), false, part);
  assert.deepEqual(Object.keys(JSON.parse(value)).sort(), ["at", "key"]);
});

test("a tab that cannot store still keeps the key while the page is open", () => {
  const closed = {getItem: () => null, setItem: () => { throw new Error("full"); }, removeItem: () => {}}, p = cash(777);
  const once = paymentIntent(p, closed);
  assert.equal(paymentIntent(p, closed).key, once.key);
  once.answered({ok: true});
  assert.notEqual(paymentIntent(p, closed).key, once.key);
});

test("the cashier desk uses it for both kinds of payment, and says it in both languages", () => {
  const read = (f) => readFileSync(new URL("../apps/web/components/billing-and-cashier/cx/" + f, import.meta.url), "utf8");
  const desk = read("CashierDesk.tsx"), words = read("words.ts");
  assert.equal(desk.match(/const once=paymentIntent\(payParts\(bill\.id,v,x\)\);/g)?.length, 2);
  assert.equal(desk.includes("bk.current"), false);
  for (const name of ["MAY_BE_RECORDED", "PAID_ONCE"]) {
    const said = desk.match(new RegExp("const " + name + '="([^"]+)"'))?.[1];
    assert.ok(said && words.includes('"' + said + '":"'), name);
  }
});
