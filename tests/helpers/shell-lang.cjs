// Switch the signed-in shell language the way a person does on the current screens:
// the top bar's language menu (summary "EN"/"FR", then English or Français), or, where a
// drawn top bar has no language menu, the account menu's EN/FR buttons.
const { waitUntil } = require("./wait-until.cjs");
const { openPhoneTools, closePhoneMenu } = require("./shell-controls.cjs");
async function setShellLanguage(page, lang, timeout = 10000) {
  if (await page.evaluate(() => document.documentElement.lang).catch(() => "") === lang) return;
  const header = page.locator("header");
  const barMenu = header.locator("details[data-bar-lang]");
  // Below 768 px the bar menu is in the page but hidden (app-shell.module.css): the account menu has the buttons there.
  if (await barMenu.count() && await barMenu.first().isVisible()) {
    if (!(await barMenu.first().evaluate(d => d.open))) await barMenu.first().locator(":scope > summary").click();
    await barMenu.first().locator(`button[lang="${lang}"]`).click();
  } else if (await openPhoneTools(page)) {
    await page.locator(`[data-phone-tools] button[lang="${lang}"]`).click();
    await waitUntil(page, l => document.documentElement.lang === l, lang, timeout);
    await closePhoneMenu(page);
  } else {
    const profile = header.locator("details[data-shell-profile]").first();
    if (!(await profile.evaluate(d => d.open))) await profile.locator(":scope > summary").click();
    await profile.locator("[data-menu-lang]").getByRole("button", { name: lang === "fr" ? /^FR,/ : /^EN,/ }).click();
    // The account menu stays open after a choice; on a phone it lies over the page, so it is closed the way a person closes it.
    if (await profile.evaluate(d => d.open)) await profile.locator(":scope > summary").click();
  }
  await waitUntil(page, l => document.documentElement.lang === l, lang, timeout);
}

module.exports = { setShellLanguage };
