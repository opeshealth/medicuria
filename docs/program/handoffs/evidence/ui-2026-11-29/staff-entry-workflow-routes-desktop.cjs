// Installed synthetic desktop navigation only. Normal visible OIDC; no domain writes.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const root = process.env.former-product_AUDIT_ROOT || path.resolve(__dirname, '../../../../..');
const web = 'https://web-synthetic.test:13443';
const expected = process.env.EXPECTED_BUILD;
if (!expected) throw Error('EXPECTED_BUILD is required; wait for the published build GO.');
const catalog = require(path.join(root, 'apps/web/lib/app-shell/catalog.json'));
const modules = catalog.groups.flatMap(group => group.modules);
const entries = [
  ['analytics', 'M28', null, 'analyticsviewer'],
  ['content', 'M30', null, 'contentauthor'],
  ['fleet', 'M39', null, 'fleetoperator'],
  ['hr', 'M24', 'hr-manager', 'hrmanager'],
  ['nutrition', 'M26', 'dietitian', 'dietitian'],
  ['offline', 'M38', null, 'offlineclerk'],
  ['reliability', 'M40', 'it-admin', 'itadmin'],
  ['audit', 'M34', 'auditor', 'auditor'],
  ['privacy', 'M32', null, 'privacyintake'],
];
const report = { startedAt: new Date().toISOString(), expectedBuild: expected, strictTLS: true,
  maximumContexts: 1, baseline: 'Source-only; old directory build was not started.',
  registeredRoutes: 46, additionalNativeTools: 2, clinicalWrites: 0, blockedMutations: 0, cases: [],
  limits: ['Navigation and authorized GET responses only; no form submission or save proof.',
    'Document rendering, task link presence and domain authorization are measured separately.',
    'No identities, records, tokens, payloads or sensitive screenshots retained.'] };
const output = process.argv[2] || path.join(__dirname, 'staff-entry-workflow-routes-desktop.json');
if (fs.existsSync(output)) { const previous = JSON.parse(fs.readFileSync(output)); report.previousRuns = [...(previous.previousRuns || []), {...previous, previousRuns: undefined}]; }
const save = () => fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
const build = () => cp.execFileSync('docker', ['exec', 'former-product-local-web-1', 'node', '-e',
  "console.log(require('fs').readFileSync('/app/apps/web/.next/BUILD_ID','utf8').trim())"],
  { encoding: 'utf8', timeout: 15000 }).trim();
const safePath = raw => new URL(raw).pathname.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
async function disclose(locator) {
  if (!await locator.isVisible()) {
    const details = locator.locator('xpath=ancestor::details[1]');
    if (await details.count()) await details.locator(':scope > summary').click();
  }
}
async function signIn(page, card, persona, language, row) {
  await page.goto(web + '/login?lang=' + language, { waitUntil: 'domcontentloaded' });
  if (card) {
    const button = page.locator('button[data-demo-role="' + card + '"]');
    await disclose(button); await button.click();
  } else await page.locator('a[href="/api/operations/auth/start"]').first().click();
  await page.waitForLoadState('domcontentloaded');
  if (new URL(page.url()).hostname === 'oidc-synthetic.test') {
    row.issuer = { pathname: new URL(page.url()).pathname, requestedPersonaPresent: await page.locator('button[data-persona="' + persona + '"]').count() > 0, personaButtonCount: await page.locator('button[data-persona]').count() };
    if (!row.issuer.requestedPersonaPresent) throw Error('Existing requested issuer persona is unavailable');
  }
  await page.waitForFunction(persona =>
    location.hostname === 'web-synthetic.test' && /^\/(workforce|platform)/.test(location.pathname) ||
    location.hostname === 'oidc-synthetic.test' && document.querySelector('button[data-persona="' + persona + '"]'),
    persona, { timeout: 45000 });
  if (new URL(page.url()).hostname === 'oidc-synthetic.test') {
    const button = page.locator('button[data-persona="' + persona + '"]');
    await disclose(button); await button.click();
  }
  await page.waitForURL(url => url.origin === web && /^\/(workforce|platform)/.test(url.pathname), { timeout: 45000 });
}
(async () => {
  let browser;
  try {
    report.buildStart = build(); assert.equal(report.buildStart, expected);
    report.sourceHead = cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    browser = await chromium.launch({ headless: true,
      executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
    report.browserVersion = browser.version();
    for (const [entry, moduleId, card, persona] of entries.filter(([entry]) => !process.env.AUDIT_ENTRIES || process.env.AUDIT_ENTRIES.split(',').includes(entry))) for (const language of ['en', 'fr']) {
      const module = modules.find(item => item.id === moduleId);
      const extras = moduleId === 'M39' ? ['/workforce/fleet/configuration'] : moduleId === 'M40' ? ['/workforce/reliability/posture'] : [];
      const targets = module.screens.map(screen => screen.route).concat(extras);
      const row = { entry, module: moduleId, language, width: language === 'fr' ? 320 : 1440,
        expectedDestination: module.screens[0].route, roleCard: card, reads: [], pageErrorCategories: [] };
      report.cases.push(row); save(); assert.equal(build(), expected);
      const context = await browser.newContext({ viewport: { width: row.width, height: 1000 },
        locale: language === 'fr' ? 'fr-CA' : 'en-CA' });
      const watchdog = setTimeout(() => context.close().catch(() => {}), 110000);
      try {
        await context.route('**/*', route => {
          const request = route.request(), url = new URL(request.url());
          const authPost = request.method() === 'POST' &&
            (url.hostname === 'oidc-synthetic.test' || url.origin === web && url.pathname === '/api/operations/auth/demo-start');
          if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && !authPost) {
            report.blockedMutations++; return route.abort('blockedbyclient');
          }
          return route.continue();
        });
        const page = await context.newPage(); row.stage = 'sign-in'; page.on('framenavigated', frame => { if (frame === page.mainFrame()) { try { row.lastDocumentPath = safePath(frame.url()); } catch {} } }); page.setDefaultTimeout(12000); page.setDefaultNavigationTimeout(20000);
        const pending = [];
        page.on('pageerror', error => row.pageErrorCategories.push(error.name));
        page.on('response', response => {
          const request = response.request(), url = new URL(response.url());
          if (request.method() !== 'GET' || url.origin !== web || !url.pathname.startsWith('/api/') || url.pathname.includes('/auth/')) return;
          const read = { path: safePath(url), status: response.status() }; row.reads.push(read);
          if (response.status() >= 400) pending.push((async () => {
            try { const body = await response.json(), code = body?.error ?? body?.code;
              if (typeof code === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(code)) read.refusalCode = code;
            } catch {}
          })());
        });
        const presentationFallback = !card && process.env.PRESENTATION_FALLBACK === 'it-admin';
        if (presentationFallback) row.presentationOnlyFallback = 'Existing visible IT administrator card; original grants unchanged; domain access is not presumed.';
        await signIn(page, presentationFallback ? 'it-admin' : card, presentationFallback ? 'itadmin' : persona, language, row);
        row.stage = 'base-route'; row.cardLandingPath = new URL(page.url()).pathname;
        row.cardLandingMatches = card ? row.cardLandingPath === row.expectedDestination : null;
        const response = await page.goto(web + '/workforce/' + entry + '?lang=' + language, { waitUntil: 'domcontentloaded' });
        row.documentStatus = response?.status() ?? null;
        await page.waitForFunction(() => Object.keys(document.querySelector('header button[aria-controls="app-sidebar"]') || {}).some(key => key.startsWith('__reactProps$')), undefined, { timeout: 15000 });
        row.destination = new URL(page.url()).pathname;
        row.destinationMatches = row.destination === row.expectedDestination;
        row.documentLanguage = await page.locator('html').getAttribute('lang');
        row.visibleHeadingCount = await page.locator('h1:visible').count();
        row.textSizes = await page.evaluate(() => {
          const elements = [...document.querySelectorAll('main button,main input,main select,main textarea,main label,main p,nav a')];
          const visible = elements.filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
          return { sampled: visible.length, below20: visible.filter(el => parseFloat(getComputedStyle(el).fontSize) < 20).map(el => ({ tag: el.tagName, fontSize: getComputedStyle(el).fontSize })).slice(0,30), minimum: visible.length ? Math.min(...visible.map(el => parseFloat(getComputedStyle(el).fontSize))) : null };
        });
        row.layout = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }));
        row.tasks = [];
        for (const target of targets) {
          const screen = module.screens.find(screen => screen.route === target);
          const legacy = screen ? '/workforce/' + entry + '/' + screen.id : null;
          const matches = page.locator('nav a[href="' + target + '"]' + (legacy ? ',nav a[href="' + legacy + '"]' : ''));
          const visibleMatches = matches.filter({visible:true});
          let candidate = await visibleMatches.count() ? visibleMatches.first() : matches.first();
          if (!await visibleMatches.count()) {
            for (let index = 0; index < await matches.count(); index++) {
              const option = matches.nth(index);
              await disclose(option);
              if (await option.isVisible()) { candidate = option; break; }
            }
          }
          const task = {path: target, present: await candidate.count() > 0};
          if (task.present) {
            await disclose(candidate);
            task.actualHref = await candidate.getAttribute('href');
            task.label = (await candidate.textContent()).trim();
            task.visible = await candidate.isVisible();
            if (!task.visible) {
              const drawer = page.locator('header button[aria-controls="app-sidebar"]');
              if (await drawer.isVisible() && await drawer.getAttribute('aria-expanded') !== 'true') {
                await drawer.click(); task.drawerOpened = true;
                await candidate.waitFor({state:'visible',timeout:3000}).catch(() => {});
                task.visible = await candidate.isVisible();
                await page.keyboard.press('Escape');
              }
            }
            task.literalLegacyAlias = task.actualHref !== target;
            const probe = await page.evaluate(async href => { const response = await fetch(href, {signal: AbortSignal.timeout(15000)}); return {status:response.status, url:response.url}; }, task.actualHref);
            task.followedStatus = probe.status; task.followedDestination = safePath(probe.url);
            task.destinationMatches = task.followedDestination === target;
          }
          row.tasks.push(task);
        }
        await Promise.race([Promise.allSettled(pending), new Promise(resolve => setTimeout(resolve, 4000))]);
        row.navigationPassed = row.destinationMatches && row.documentStatus === 200 && row.tasks.every(task => task.present && task.visible && task.followedStatus === 200 && task.destinationMatches);
        row.completed = true;
      } catch (error) { row.errorCategory = error.name; row.safeDiagnostic = String(error.message).split('\n')[0].replace(/https?:[^ ]+/g,'[url]').slice(0,160); row.completed = false; }
      finally { clearTimeout(watchdog); await context.close(); save(); }
      console.log(JSON.stringify({ entry, language, completed: row.completed, navigationPassed: row.navigationPassed }));
    }
    report.buildEnd = build(); assert.equal(report.buildEnd, expected);
    report.completedAt = new Date().toISOString();
    report.summary = { cases: report.cases.length, completed: report.cases.filter(row => row.completed).length,
      navigationPassed: report.cases.filter(row => row.navigationPassed).length,
      cardLandingsPassed: report.cases.filter(row => row.cardLandingMatches === true).length };
    save();
    if (report.cases.some(row => !row.navigationPassed || row.cardLandingMatches === false)) process.exitCode = 1;
  } finally { await browser?.close(); }
})().catch(error => { report.fatalCategory = error.name; save(); console.error(error.name); process.exitCode = 1; });
