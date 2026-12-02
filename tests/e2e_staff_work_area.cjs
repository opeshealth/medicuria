// Shared by the M10 and M24 synthetic browser audits. This helper uses visible controls only.
async function signIn(page, web, persona) {
  await page.goto(web + "/api/operations/auth/start", {waitUntil: "domcontentloaded"});
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({state: "attached", timeout: 15000});
  const disclosure = page.locator("details:not([open])").filter({has: button});
  if (await disclosure.count()) await disclosure.locator(":scope > summary").click();
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce")), button.click()]);
  await page.locator("header").getByRole("button", {name: /^(Sign out|Se déconnecter)$/}).waitFor();
}

async function openWorkArea(page, group, mod, lang) {
  await page.locator("#app-sidebar").getByRole("link", {name: group[lang], exact: true}).click();
  await page.waitForURL(u => u.pathname.startsWith("/workforce/clinical/"));
  if (new URL(page.url()).pathname === mod.screens[0].route) return;
  const workspaces = page.getByRole("navigation", {name: (lang === "fr" ? "Espaces dans " : "Workspaces in ") + group[lang], exact: true});
  await workspaces.locator("summary").click();
  await workspaces.getByRole("link", {name: mod[lang], exact: true}).click();
  await page.waitForURL(u => u.pathname === mod.screens[0].route);
}

async function mobileMenu(page, group, lang) {
  const menu = page.locator('header button[aria-controls="app-sidebar"]');
  await menu.click();
  await page.locator("#app-sidebar").getByRole("link", {name: group[lang], exact: true}).waitFor();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-controls") === "app-sidebar");
}

module.exports = {signIn, openWorkArea, mobileMenu};
