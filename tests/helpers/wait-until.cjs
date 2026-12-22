// Polls a predicate with page.evaluate until it is true. page.waitForFunction re-evaluates its predicate as a string inside the page, which the
// product's Content Security Policy (no 'unsafe-eval') rightly refuses as soon as the first try is not yet true; the policy stays as it is.
async function waitUntil(page, fn, arg, timeout = 10000) {
  const end = Date.now() + timeout;
  for (;;) {
    // A navigation in progress destroys the page's context: that try counts as "not yet".
    if (await page.evaluate(fn, arg).catch(() => false)) return;
    if (Date.now() > end) throw new Error("waitUntil: not true after " + timeout + " ms: " + String(fn).slice(0, 160));
    await new Promise(r => setTimeout(r, 100));
  }
}
module.exports = { waitUntil };
