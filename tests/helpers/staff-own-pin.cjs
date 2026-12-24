"use strict";
// SYNTHETIC stacks only. Signs a browser page in through the staff sign-in form with the staff ID, as a member of staff does the first time: the one-time
// password of the seed's handout, then a password and a PIN of their own. The PIN is given back, because only it opens the locked screen again
// (the persona buttons know no PIN). Same steps as tests/m03_triage_to_consultation.browser.cjs. Nothing secret is written or printed.
const { execFileSync } = require("node:child_process");
const { createHmac } = require("node:crypto");
const path = require("node:path");
const { pause } = require("./page-evidence.cjs");
const ROOT = path.resolve(__dirname, "../..");
const COMPOSE = ["compose", ...["compose.yaml", "compose.e2e.yaml", "compose.staff-signin.yaml"].flatMap(f => ["-f", "deploy/synthetic/" + f])];

let accounts = null;
/** Handout lines are staffId|persona|label|oneTimePassword; the last line of a persona counts. Kept in memory only. */
function account(persona, Blocked) {
  if (!accounts) {
    accounts = new Map();
    let text;
    // The error of a failed command could repeat its output, so only its place is told.
    try { text = execFileSync("docker", [...COMPOSE, "run", "--rm", "--no-deps", "-T", "staff-signin-handout"], { encoding: "utf8", cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }); }
    catch { throw new Blocked("the handout of the staff accounts could not be read"); }
    for (const line of text.split(/\r?\n/)) { const p = line.trim().split("|"); if (p.length === 4 && p[3]) accounts.set(p[1], { staffId: p[0], once: p[3] }); }
  }
  const a = accounts.get(persona);
  if (!a) throw new Blocked(`the handout holds no account for ${persona}`);
  return a;
}
const derived = (a, what) => createHmac("sha256", a.once).update("medicuria own " + what).digest();
/** Allowed by PinPolicy: not one digit repeated, no rising or falling run, nothing of the staff ID. */
function choosePin(a, length) {
  const id = a.staffId.replace(/\D/g, "");
  for (let i = 0; i < 1000; i++) {
    const pin = [...derived(a, "pin " + i)].map(b => b % 10).join("").slice(0, length);
    const run = d => [...pin].every((c, k) => !k || (Number(pin[k - 1]) + d) % 10 === Number(c));
    if (!run(0) && !run(1) && !run(9) && !(id && (id.includes(pin) || pin.includes(id.slice(0, 6))))) return pin;
  }
  throw new Error("no PIN allowed by the rules was found");
}
/** @returns the PIN of this account */
async function signInWithOwnPin(page, web, persona, Blocked) {
  const host = new URL(web).hostname;
  if (!/(^|\.)(test|localhost)$/.test(host) && host !== "127.0.0.1") throw new Error("own PIN sign-in: synthetic hosts only");
  const a = account(persona, Blocked), password = "Own-" + derived(a, "password").toString("hex").slice(0, 24);
  const posted = end => page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith(end), { timeout: 30000 });
  const attempt = async secret => {
    for (let i = 0; i < 25; i++) {
      await page.goto(web + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
      await page.locator("#staff_id").fill(a.staffId, { timeout: 15000 });
      const byPassword = page.locator('input[name="method"][value="PASSWORD"]');
      if (!await byPassword.isChecked()) await byPassword.check({ force: true });
      await page.locator("#secret").fill(secret);
      const [answer] = await Promise.all([posted("/signin"), page.getByRole("button", { name: /^(Sign in|Se connecter)$/ }).click()]);
      // Too many tries from this address in a short time: waited out, as a person must.
      if (answer.status() !== 429) return answer.status();
      await pause(6000);
    }
    throw new Blocked("the sign-in service kept refusing further tries");
  };
  let status = await attempt(a.once), pin = choosePin(a, 6);
  if (status === 200) {
    await page.locator("#new_pin").waitFor({ timeout: 15000 });
    pin = choosePin(a, Number(await page.locator("#new_pin").getAttribute("maxlength")) || 6);
    for (const [id, value] of [["current", a.once], ["new_password", password], ["new_password2", password], ["new_pin", pin], ["new_pin2", pin]]) await page.locator("#" + id).fill(value);
    const [saved] = await Promise.all([posted("/signin/first"), page.getByRole("button", { name: /^(Save and continue|Enregistrer et continuer)$/ }).click()]);
    status = saved.status();
  } else if (status === 401) status = await attempt(password); // This helper already gave the account its password on this stack.
  if (status !== 303) throw new Blocked(`${persona}: the sign-in form answered ${status}`);
  await page.waitForURL(u => u.origin === web && u.pathname.startsWith("/workforce"), { timeout: 45000 });
  await page.waitForLoadState("domcontentloaded");
  return pin;
}
module.exports = { signInWithOwnPin };
