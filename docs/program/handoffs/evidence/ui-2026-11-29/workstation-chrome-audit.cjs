// Observe staff-facing labels and navigation in Chrome on the installed synthetic web.
// No staff session, clinical records, screenshots, or domain mutations are required.
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { execFileSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "../../../../..");
const catalog = require(path.join(root, "apps/web/lib/app-shell/catalog.json"));
const origin = "https://web-synthetic.test:13443";
const [expectedBuild, output, mode] = process.argv.slice(2);
assert.ok(expectedBuild && output, "Supply the installed build ID and a report file.");
const modules = catalog.groups.flatMap(group => group.modules);
const screens = [...catalog.shared.screens, ...modules.flatMap(module => module.screens)];
const sample = new Set(modules.map(module => module.screens[0].id));
for (const id of ["G-S01", "G-S06", "M03-S02", "M04-S03", "M05-S03", "M06-S03",
  "M08-S02", "M12-S05", "M17-P01-S01", "M27-S03", "M29-S03", "M31-S02", "M33-S07"]) sample.add(id);
if (mode === "--all-screens") for (const screen of screens) sample.add(screen.id);
const build = () => execFileSync("docker", ["exec", "former-product-local-web-1", "cat",
  "/app/apps/web/.next/BUILD_ID"], { encoding: "utf8" }).trim();

async function measure(page, screen, language) {
  const response = await page.goto(origin + screen.route, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("h1", { state: "visible", timeout: 10000 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const observed = await page.evaluate(() => {
    const pattern = /\b(?:M\d{2}(?:-P\d{2})?(?:-S\d{2})?|G-S\d{2})\b/g;
    const visible = element => element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === "visible";
    const displayed = selector => [...document.querySelectorAll(selector)].filter(visible);
    const tokens = (selector, value) => [...new Set(displayed(selector)
      .flatMap(element => (value(element) || "").match(pattern) || []))];
    const text = element => element.innerText;
    const readingElements = displayed("p,label,a,button,input,select,textarea,td,th,dt,dd,legend,small,code,summary")
      .filter(element => element.matches("input,select,textarea") || element.textContent.trim().length);
    const fontSizes = readingElements.map(element => parseFloat(getComputedStyle(element).fontSize));
    return {
      documentLanguage: document.documentElement.lang,
      visiblePageHeadings: displayed("h1").length,
      unintegratedScreen: !!document.querySelector('[data-domain-state="unintegrated"]'),
      measuredTextElements: fontSizes.length,
      minimumReadingSize: fontSizes.length ? Math.min(...fontSizes) : null,
      below20px: fontSizes.filter(size => size < 20).length,
      headingCodes: tokens("h1, [class*='eyebrow' i], [class*='kicker' i]", text),
      taskLinkCodes: tokens("nav a, nav strong", text),
      navigationLabelCodes: tokens("nav[aria-label]", element => element.getAttribute("aria-label")),
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth
    };
  });
  return { screen: screen.id, language, status: response.status(), ...observed };
}

async function main() {
  assert.equal(build(), expectedBuild);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  const report = {
    application: execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim(),
    build: expectedBuild, browser: browser.version(), startedUTC: new Date().toISOString(),
    scope: mode === "--all-screens" ? "Every registered page in both languages. Publicly rendered headings and navigation only." :
      "One registered entrance for each module plus thirteen shared or alternate tasks. Publicly rendered headings and navigation only.",
    writesAttempted: 0, cases: []
  };
  try {
    for (const language of ["en", "fr"]) {
      const context = await browser.newContext({
        viewport: { width: language === "en" ? 1440 : 320, height: 900 },
        locale: language === "en" ? "en-CA" : "fr-CA"
      });
      try {
        await context.route("**/*", route => {
          if (["GET", "HEAD", "OPTIONS"].includes(route.request().method())) return route.continue();
          report.writesAttempted++;
          return route.abort();
        });
        const page = await context.newPage();
        for (const id of sample) {
          const screen = screens.find(item => item.id === id);
          assert.ok(screen, id);
          try {
            report.cases.push(await measure(page, screen, language));
          } catch (error) {
            report.cases.push({ screen: id, language, error: error.name });
          }
        }
      } finally {
        await context.close();
      }
    }
    report.buildAtEnd = build();
    assert.equal(report.buildAtEnd, expectedBuild);
    report.finishedUTC = new Date().toISOString();
    report.summary = {
      completed: report.cases.filter(row => row.status === 200).length,
      withHeadingCodes: report.cases.filter(row => row.headingCodes?.length).length,
      withTaskLinkCodes: report.cases.filter(row => row.taskLinkCodes?.length).length,
      withNavigationLabelCodes: report.cases.filter(row => row.navigationLabelCodes?.length).length,
      languageMismatches: report.cases.filter(row => row.documentLanguage && row.documentLanguage !== row.language).length,
      unavailableMeasurements: report.cases.filter(row => row.error).length,
      multiplePageHeadings: report.cases.filter(row => row.visiblePageHeadings > 1).length,
      unintegratedScreens: report.cases.filter(row => row.unintegratedScreen).length,
      measuredTextElements: report.cases.reduce((count, row) => count + (row.measuredTextElements || 0), 0),
      textElementsBelow20px: report.cases.reduce((count, row) => count + (row.below20px || 0), 0),
      overflows: report.cases.filter(row => row.pageWidth > row.viewportWidth).length
    };
    writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify(report.summary));
    assert.equal(report.summary.completed, sample.size * 2);
    assert.equal(report.writesAttempted, 0);
    if (process.argv.includes("--require-clean")) {
      for (const metric of ["withHeadingCodes", "withTaskLinkCodes", "withNavigationLabelCodes",
        "languageMismatches", "unavailableMeasurements", "multiplePageHeadings", "overflows", "textElementsBelow20px"]) {
        assert.equal(report.summary[metric], 0, metric);
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.name, error.message); process.exitCode = 1; });
