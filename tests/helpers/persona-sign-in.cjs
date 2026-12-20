"use strict";
// SYNTHETIC stacks only: signs a browser page in as one demo persona through the ordinary OIDC code + PKCE flow.
// 1. The synthetic issuer's persona page offers button[data-persona=<key>]: click it.
// 2. With compose.staff-signin.yaml the issuer's /authorize sends people to the staff ID form instead of the persona page
//    (deploy/synthetic/oidc-issuer/Issuer.java, startStaffSignin). The issuer still honours login_hint=<persona> while
//    demo personas are on, which is how deploy/synthetic/e2e/demo-session.mjs signs in; do the same here.
// Nothing is faked: the token comes from the issuer and the web's own callback; a refused hint is reported, never passed.
const { revealAccount } = require("../../deploy/synthetic/e2e/reveal-account.cjs");

const SYNTHETIC_HOSTS = new Set(["web-synthetic.test", "localhost", "127.0.0.1", "medicuria.hospital"]);

/**
 * @param page  Playwright page
 * @param web   web origin (https://web-synthetic.test:13443 in CI)
 * @param persona  persona key from the issuer's personas file
 * @param Blocked  the caller's Blocked error class (reported as BLOCKED, not BROKEN)
 */
async function personaSignIn(page, web, persona, Blocked) {
  const host = new URL(web).hostname.toLowerCase();
  if (!SYNTHETIC_HOSTS.has(host)) throw new Error(`persona sign-in refuses ${web}: synthetic hosts only`);
  const reached = () => page.waitForURL(u => u.origin === web && u.pathname.startsWith("/workforce"), { timeout: 30000 });
  const first = await page.goto(web + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  if (await button.count()) {
    await revealAccount(page, button);
    await Promise.all([reached(), button.click()]);
  } else {
    // Staff sign-in overlay: the page just walked start -> /authorize -> /staff-signin. Take that authorize address from the redirect
    // chain (its state and verifier cookies are already in this context) and add the persona hint. Not page.request: it ignores the
    // browser's --host-resolver-rules and cannot reach the synthetic hosts in CI.
    let authorize = null;
    for (let r = first && first.request(); r && !authorize; r = r.redirectedFrom())
      if (/\/authorize$/.test(new URL(r.url()).pathname)) authorize = new URL(r.url());
    if (!authorize) throw new Blocked(`persona ${persona} not offered: sign-in start answered ${first ? first.status() : "nothing"} at ${new URL(page.url()).pathname} with no authorize step`);
    authorize.searchParams.set("login_hint", persona);
    const nav = page.goto(authorize.toString(), { waitUntil: "domcontentloaded" }).catch(() => null);
    try { await reached(); }
    catch {
      await nav;
      const body = ((await page.locator("body").innerText().catch(() => "")) || "").slice(0, 160);
      throw new Blocked(`persona ${persona} not offered on the synthetic sign-in page, and login_hint was refused: ${body || page.url()}`);
    }
  }
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}

module.exports = { personaSignIn };
