// Drives the current staff shell through its visible controls, drawn bars included (owner, 13 Dec 2026: drawn UI replaces the role's UI).
// - Language: the bar's language menu (details[data-bar-lang]); a drawn bar has none, so the profile menu's EN/FR group is used.
// - Sign out lives in the profile menu (details[data-shell-profile]).
// - A signed-out visitor to a staff page is redirected to /login (apps/web/proxy.ts); a shell page without a session offers header a[href="/login"].
// - Phones: the drawn phone bar (nav[data-shell-mbar]) carries the Menu button; the header one is used when it is visible.
const { waitUntil } = require("./wait-until.cjs");
const LANG_LABELS = {
  en: ["EN, show this page in English", "EN, afficher cette page en anglais"],
  fr: ["FR, afficher cette page en français", "FR, show this page in French"],
};

// Drawings 1 to 4 on a phone: the bar holds only Menu, the logo and the bell; the account's entries are in the opened menu (AppShell.tsx,
// data-phone-tools). Answers that block, opened, or null when the bar itself shows the account menu.
async function openPhoneTools(page) {
  const tools = page.locator("[data-phone-tools]").first();
  if (await page.locator("header details[data-shell-profile]").first().isVisible() || !(await tools.count())) return null;
  await openPhoneMenu(page);
  await tools.waitFor({ state: "visible", timeout: 10000 });
  return tools;
}
async function closePhoneMenu(page) {
  const open = page.locator('button[aria-controls="app-sidebar"][aria-expanded="true"]:visible').first();
  if (await open.count()) await open.click();
}

async function openProfile(page) {
  const tools = await openPhoneTools(page);
  if (tools) return tools;
  const profile = page.locator("header details[data-shell-profile]").first();
  if (!(await profile.evaluate(d => d.open))) await profile.locator(":scope > summary").click();
  return profile;
}

async function setShellLang(page, lang) {
  await page.locator("header").first().waitFor({ timeout: 15000 });
  if ((await page.evaluate(() => document.documentElement.lang)) !== lang) {
    const bar = page.locator("header details[data-bar-lang]").first();
    if ((await bar.count()) && (await bar.isVisible())) {
      if (!(await bar.evaluate(d => d.open))) await bar.locator(":scope > summary").click();
      await bar.locator(`button[lang="${lang}"]`).click();
    } else {
      const tools = await openPhoneTools(page), profile = tools ?? await openProfile(page);
      if (tools) {
        await tools.locator(`button[lang="${lang}"]`).click();
        await waitUntil(page, l => document.documentElement.lang === l, lang);
        await closePhoneMenu(page);
      } else {
        await profile.locator(LANG_LABELS[lang].map(l => `[data-menu-lang] button[aria-label="${l}"]`).join(", ")).first().click();
        // The account menu stays open after a choice; on a phone it lies over the page, so it is closed the way a person closes it.
        if (await profile.evaluate(d => d.open)) await profile.locator(":scope > summary").click();
      }
    }
  }
  await waitUntil(page, l => document.documentElement.lang === l, lang);
}

async function waitSignedIn(page, timeout = 30000) {
  await page.locator("header details[data-shell-profile]").first().waitFor({ state: "attached", timeout });
}

async function signOut(page) {
  const profile = await openProfile(page);
  await profile.locator("[data-shell-signout-menu]").or(profile.getByRole("button", { name: /^(Sign out|Se déconnecter)$/ })).first().click();
}

async function isSignedOut(page) {
  if (new URL(page.url()).pathname === "/login") return true;
  return (await page.locator('header a[href="/login"]').count()) > 0 && !(await page.locator("header details[data-shell-profile]").count());
}

async function waitSignedOut(page, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await isSignedOut(page)) return;
    await page.waitForTimeout(250);
  }
  throw new Error("the signed-out visitor is neither sent to /login nor offered sign-in");
}

async function openPhoneMenu(page) {
  const buttons = page.locator('header button[aria-controls="app-sidebar"]:not([data-shell-all-areas]), nav[data-shell-mbar] button[aria-controls="app-sidebar"]');
  const n = await buttons.count();
  for (let i = 0; i < n; i++) {
    const b = buttons.nth(i);
    if (await b.isVisible()) { if ((await b.getAttribute("aria-expanded")) !== "true") await b.click(); return b; }
  }
  throw new Error("no visible Menu button for the sidebar");
}

module.exports = { setShellLang, openProfile, waitSignedIn, signOut, isSignedOut, waitSignedOut, openPhoneMenu, openPhoneTools, closePhoneMenu };
