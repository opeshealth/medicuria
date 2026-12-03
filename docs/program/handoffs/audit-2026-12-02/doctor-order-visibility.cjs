// Read-only Medicuria synthetic desktop observation. Run from the audited product checkout.
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const origin = "https://web-synthetic.test:13443";
const accounts = [
  {
    persona: "clinician",
    label: "Doctor",
    screens: [
      ["M08-S01", "/api/medication/proxy/worklist"],
      ["M11-S01", "/api/lab/proxy/orders"],
      ["M11-S08", "/api/lab/proxy/critical/open"],
      ["M37-S01", "/api/operations/proxy/connectors/M37/queue"],
    ],
  },
  {
    persona: "labordering",
    label: "Lab Ordering Clinician",
    screens: [
      ["M11-S01", "/api/lab/proxy/orders"],
      ["M11-S08", "/api/lab/proxy/critical/open"],
    ],
  },
];

async function observeAccount(browser, account) {
  const context = await browser.newContext({ locale: "en-US" });
  try {
    const page = await context.newPage();
    await page.goto(origin + "/api/operations/auth/start");
    if (new URL(page.url()).hostname !== "oidc-synthetic.test") {
      throw new Error("Expected the synthetic demo issuer");
    }
    const button = page.locator('button[data-persona="' + account.persona + '"]');
    await button.waitFor({ state: "attached" });
    if (!(await button.isVisible())) {
      await button.locator("xpath=ancestor::details[1]").locator("summary").click();
    }
    await button.click();
    await page.waitForURL(url => url.origin === origin && url.pathname.startsWith("/workforce"));
    await page.route("**/api/**", route => {
      if (["GET", "HEAD", "OPTIONS"].includes(route.request().method())) return route.continue();
      return route.abort();
    });

    const observations = [];
    for (const [screen, endpoint] of account.screens) {
      const [api, document] = await Promise.all([
        page.waitForResponse(response => response.url().split("?")[0] === origin + endpoint
          && response.request().method() === "GET"),
        page.goto(origin + "/workforce/clinical/" + screen + "?lang=en", { waitUntil: "domcontentloaded" }),
      ]);
      const row = { role: account.label, screen, endpoint, documentStatus: document.status(), apiStatus: api.status() };
      if (api.ok() && screen === "M11-S08") {
        const body = await api.json();
        if (!Array.isArray(body.notifications)) throw new Error("Unexpected critical queue response");
        row.queueEmpty = body.notifications.length === 0;
      } else if (!api.ok()) {
        const body = await api.json().catch(() => ({}));
        const code = body.code || body.error;
        if (typeof code === "string" && /^[a-z_]{1,64}$/.test(code)) row.errorCode = code;
      }
      observations.push(row);
    }
    return observations;
  } finally {
    await context.close();
  }
}

async function main() {
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
  try {
    const observations = [];
    for (const account of accounts) observations.push(...await observeAccount(browser, account));
    console.log(JSON.stringify({ observedAt: new Date().toISOString(), environment: "local synthetic desktop",
      observations }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
