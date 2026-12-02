// Open the account disclosure through its visible summary before selecting a synthetic role.
async function revealAccount(page, button) {
  await button.waitFor({ state: "attached", timeout: 15000 });
  const disclosure = page.locator("details:not([open])").filter({ has: button });
  if (await disclosure.count()) {
    await disclosure.locator(":scope > summary").click();
  }
  await button.waitFor({ state: "visible", timeout: 15000 });
  return button;
}

module.exports = { revealAccount };
