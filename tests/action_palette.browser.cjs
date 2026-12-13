// Browser regression for the locally trusted synthetic HTTPS stack. Uses its normal demo sign-in flow.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const origin = "https://web-synthetic.test:" + (process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443");
const navy = "rgb(7, 54, 86)";
const white = "rgb(255, 255, 255)";
const hover = "rgb(16, 71, 102)";
const pressed = "rgb(9, 44, 70)";
const focus = "rgb(22, 100, 212)";

async function colors(control, background, label) {
  await control.waitFor({ state: "visible" });
  const actual = await control.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.backgroundColor, style.color];
  });
  assert.deepEqual(actual, [background, label]);
}

async function checkLogin(browser, lang, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(origin + "/login?lang=" + lang);
    const signIn = page.getByRole("link", {name: lang === "en" ? "Sign in" : "Se connecter", exact: true});
    await colors(signIn, navy, white);
    await page.keyboard.press("Tab");
    await signIn.focus();
    const ring = await signIn.evaluate(el => {
      const css = getComputedStyle(el);
      return [el.matches(":focus-visible"), css.outlineStyle, css.outlineColor];
    });
    assert.deepEqual(ring, [true, "solid", focus]);
    await signIn.hover();
    await colors(signIn, hover, white);
    await page.mouse.down();
    try {
      await colors(signIn, pressed, white);
    } finally {
      await page.mouse.move(0, 0);
      await page.mouse.up();
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log("PASS login, focus, hover, pressed and reflow", lang, width);
  } finally {
    await context.close();
  }
}

async function workspace(browser, role, check, width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(origin + "/login?lang=en");
    const card = page.locator('button[data-demo-role="' + role.id + '"]');
    if (!await card.isVisible()) await card.locator("xpath=ancestor::details").locator("summary").click();
    await card.click();
    if (new URL(page.url()).hostname === "oidc-synthetic.test") {
      const persona = page.locator('button[data-persona="' + role.persona + '"]');
      if (!await persona.isVisible()) await persona.locator("xpath=ancestor::details").locator("summary").click();
      await persona.click();
    }
    await page.waitForURL(url => url.origin === origin && (url.pathname === new URL(role.home, origin).pathname || url.pathname.startsWith(new URL(role.home, origin).pathname + "/")), {waitUntil: "domcontentloaded"});
    await page.mouse.move(0, 0);
    await check(page);
    console.log("PASS workspace", role.id, width);
  } finally {
    await context.close();
  }
}

async function main() {
  const { DEMO_ROLES } = await import("../apps/web/lib/demo-login.mjs");
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
  try {
    await checkLogin(browser, "en", 1440);
    await checkLogin(browser, "fr", 320);
    // The pharmacist (R11) and the laboratory (R15) see only their drawn pages (owner, 13 Dec 2026: a total swap): the drawn primary
    // action of the queue and of the samples page.
    const drawn = {pharmacist: "/workforce/pharmacy/dispensing-queue", "lab-technician": "/workforce/laboratory/laboratory-orders"};
    for (const [id, label] of [["doctor","Load authorized record"],["nurse","Load"],["pharmacist","Take next prescription"],["lab-technician","Register sample"]]) {
      await workspace(browser, DEMO_ROLES.find(r => r.id === id), async page => {
        if (drawn[id]) await page.goto(origin + drawn[id], {waitUntil: "domcontentloaded"});
        const main = page.locator("main").last();
        await colors(main.getByRole("button", { name: label, exact: true }).first(), navy, white);
        if (id === "doctor") {
          const search = main.getByRole("button", {name: "Search", exact:true});
          assert.ok(await search.isDisabled());
          const contrast = await search.evaluate(el => {
            const s = getComputedStyle(el);
            return s.backgroundColor !== s.color && s.backgroundColor !== "rgb(7, 54, 86)";
          });
          assert.ok(contrast);
        }
      }, id === "nurse" ? 390 : 1440);
    }
    await workspace(browser, DEMO_ROLES.find(r => r.id === "accountant"), async page => {
      await colors(page.getByRole("tab", { name: "Billing account" }), navy, white);
      await colors(page.getByRole("button", { name: "Refresh", exact: true }), white, navy);
    });
    await workspace(browser, DEMO_ROLES.find(r => r.id === "patient"), async page => {
      await colors(page.getByRole("button", { name: "Home", exact: true }), "rgb(232, 240, 254)", "rgb(11, 74, 162)");
      await colors(page.getByRole("button", { name: "Book an appointment", exact: true }), white, navy);
      await colors(page.getByRole("button", { name: "Switch", exact: true }), navy, white);
    });
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
