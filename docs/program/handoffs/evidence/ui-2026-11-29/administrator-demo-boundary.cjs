// Read-only installed native-task and normal role-card follow-up. No domain writes.
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const root = process.env.former-product_AUDIT_ROOT || path.resolve(__dirname, '../../../../..');
const web = 'https://web-synthetic.test:13443', expected = process.env.EXPECTED_BUILD;
const output = process.argv[2] || path.join(__dirname, 'administrator-demo-boundary.json');
const report = { startedAt: new Date().toISOString(), expectedBuild: expected, strictTLS: true, maximumContexts: 1, blockedDomainMutations: 0, clinicalWrites: 0, cases: [], limits: ["Only normal existing IT administrator card/OIDC and GET navigation, no domain writes, privileges or role changes.", "Seeded IT persona has four M40 read capabilities; it is not blanket hospital administration.", "Public task links and200HTML do not prove permission for their actions. Native M40 health/incidents actual API reads are recorded separately.", "Other admin-named personas are source-catalogue findings only; not independently signed in or authorized by this pass."] };
if (fs.existsSync(output)) {
    const previous = JSON.parse(fs.readFileSync(output));
    report.previousRuns = [...(previous.previousRuns || []), { ...previous, previousRuns: undefined }];
}
const save = () => fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
const safePath = raw => new URL(raw).pathname.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
const build = () => cp.execFileSync('docker', ['exec', 'former-product-local-web-1', 'node', '-e', "console.log(require('fs').readFileSync('/app/apps/web/.next/BUILD_ID','utf8').trim())"], { encoding: 'utf8', timeout: 15000 }).trim();
async function disclose(locator) {
    if (!await locator.isVisible()) {
        const details = locator.locator('xpath=ancestor::details[1]');
        if (await details.count())
            await details.locator(':scope > summary').click();
    }
}
async function signIn(page, card, persona, language, row) {
    await page.goto(web + '/login?lang=' + language, { waitUntil: 'domcontentloaded' });
    if (card) {
        const button = page.locator('button[data-demo-role="' + card + '"]');
        await disclose(button);
        await button.click();
    }
    else
        await page.locator('a[href="/api/operations/auth/start"]').first().click();
    await page.waitForLoadState('domcontentloaded');
    if (new URL(page.url()).hostname === 'oidc-synthetic.test') {
        row.issuer = { pathname: new URL(page.url()).pathname, requestedPersonaPresent: await page.locator('button[data-persona="' + persona + '"]').count() > 0, personaButtonCount: await page.locator('button[data-persona]').count() };
        if (!row.issuer.requestedPersonaPresent)
            throw Error('Existing requested issuer persona is unavailable');
    }
    await page.waitForFunction(persona => location.hostname === 'web-synthetic.test' && /^\/(workforce|platform)/.test(location.pathname) ||
        location.hostname === 'oidc-synthetic.test' && document.querySelector('button[data-persona="' + persona + '"]'), persona, { timeout: 45000 });
    if (new URL(page.url()).hostname === 'oidc-synthetic.test') {
        const button = page.locator('button[data-persona="' + persona + '"]');
        await disclose(button);
        await button.click();
    }
    await page.waitForURL(url => url.origin === web && /^\/(workforce|platform)/.test(url.pathname), { timeout: 45000 });
}
async function measureHome(page) {
 const main=page.locator('main[data-shell-home]');
 await page.waitForFunction(()=>Object.keys(document.querySelector('main[data-shell-home]')||{}).some(key=>key.startsWith('__reactProps$')));
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await page.waitForTimeout(750);
 const section=main.locator('#workspace-tasks').locator('xpath=ancestor::section[1]');
 const links=await section.locator('a').evaluateAll(items=>items.map(a=>{
  const details=a.closest('details'),style=getComputedStyle(a),rect=a.getBoundingClientRect();
  return {path:new URL(a.href).pathname,label:a.textContent.trim(),inMore:!!details,detailsOpen:details?details.open:null,summaryAriaExpanded:details?.querySelector('summary')?.getAttribute('aria-expanded')??null,rectangleExists:!!a.getClientRects().length,visible:(!details||details.open)&&style.visibility!=='hidden'&&rect.width>0&&rect.height>0};
 }));
 return {links,primary:links.filter(link=>!link.inMore&&link.visible),optional:links.filter(link=>link.inMore),disclosures:await section.locator('details').evaluateAll(items=>items.map(details=>({open:details.open,label:details.querySelector('summary')?.textContent.trim(),summaryAriaExpanded:details.querySelector('summary')?.getAttribute('aria-expanded'),accessHint:[...details.querySelectorAll('p')].map(p=>p.textContent.trim())}))),overviewPresent:await main.locator('#workspace-overview').count()>0,analyticsPanelPresent:await main.locator('#overview-indicators').count()>0};
}
(async () => {
    let browser;
    try {
        report.buildStart = build();
        if (expected)
            assert.equal(report.buildStart, expected);
        report.sourceHead = cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
        report.sourceBoundary = { card: 'it-admin', persona: 'itadmin', labelEn: 'IT / Platform administrator', labelFr: 'Administrateur informatique / plateforme', intendedLanding: '/workforce/reliability/health', permissions: ['m40:health_read', 'm40:telemetry_read', 'm40:backup_read', 'm40:recovery_read'], notBlanketHospitalAdmin: true, sourceReferences: ['apps/web/lib/demo-login.mjs:25', 'deploy/synthetic/init/secrets.sh:260', 'apps/web/app/workforce/reliability/page.tsx'], otherAdminNamedPersonas: ['portaladmin: separate M18 configuration', 'payeradmin: separate M20 configuration'], hrManager: 'Separate M24 personnel/leave/roster scope, not all-hospital administration' };
        browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
        report.browserVersion = browser.version();
        for (const lang of ['en', 'fr']) {
            assert.equal(build(), report.buildStart);
            const row = { lang, width: lang === 'fr' ? 320 : 1440, reads: [], domainGetRequests:[], pageErrors: [] };
            report.cases.push(row);
            save();
            const context = await browser.newContext({ viewport: { width: row.width, height: 1000 }, locale: lang === 'fr' ? 'fr-CA' : 'en-CA' });
            const watchdog = setTimeout(() => context.close().catch(() => { }), 90000);
            try {
                await context.route('**/*', route => { const req = route.request(), url = new URL(req.url()); const authPost = req.method() === 'POST' && (url.hostname === 'oidc-synthetic.test' || url.origin === web && url.pathname === '/api/operations/auth/demo-start'); if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method()) && !authPost) {
                    report.blockedDomainMutations++;
                    return route.abort('blockedbyclient');
                } return route.continue(); });
                const page = await context.newPage();
                page.setDefaultTimeout(15000);
                page.setDefaultNavigationTimeout(20000);
                const pending = [];
                page.on('request',request=>{const url=new URL(request.url());if(request.method()==='GET'&&url.origin===web&&url.pathname.startsWith('/api/')&&!url.pathname.includes('/auth/'))row.domainGetRequests.push({phase:row.phase||'landing',path:safePath(url)});});
                page.on('pageerror', e => row.pageErrors.push(e.name));
                page.on('response', res => { const req = res.request(), url = new URL(res.url()); if (req.method() !== 'GET' || url.origin !== web || !url.pathname.startsWith('/api/') || url.pathname.includes('/auth/'))
                    return; const read = { path: safePath(url), status: res.status() }; row.reads.push(read); if (res.status() >= 400)
                    pending.push((async () => { try {
                        const body = await res.json(), code = body?.error ?? body?.code;
                        if (typeof code === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(code))
                            read.refusalCode = code;
                    }
                    catch { } })()); });
                const health = page.waitForResponse(res => new URL(res.url()).pathname === '/api/reliability/proxy/health-board', { timeout: 45000 }).catch(() => null);
                await signIn(page, 'it-admin', 'itadmin', lang, row);
                row.landingPath = new URL(page.url()).pathname;
                row.landingMatches = row.landingPath === '/workforce/reliability/health';
                const nav = page.getByRole('navigation', { name: lang === 'fr' ? 'Postes de fiabilité' : 'Reliability workstations', exact: true });
                await nav.waitFor({ state: 'visible' });
                await health;
                row.nativeTasks = await nav.locator('a').evaluateAll(items => items.map(a => ({ path: new URL(a.href).pathname, label: a.textContent.trim(), current: a.getAttribute('aria-current'), visible: !!a.getClientRects().length })));
                row.landingLanguage = await page.locator('html').getAttribute('lang');
                row.layout = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }));
                const home = page.locator('#app-sidebar nav a').first();
                row.homeHref = await home.getAttribute('href');row.phase='workforce-home';
                await page.goto(web + row.homeHref, { waitUntil: 'domcontentloaded' });
                await page.locator('main[data-shell-home]').waitFor();
                row.workforceHome=await measureHome(page);row.homeFirstTasks=row.workforceHome.links;
                row.phase='platform-home';await page.goto(web + '/platform', { waitUntil: 'domcontentloaded' });
                await page.locator('main[data-shell-home="platform"]').waitFor();
                row.platformHome=await measureHome(page);row.platformFirstTasks=row.platformHome.links;
                await Promise.race([Promise.allSettled(pending), new Promise(resolve => setTimeout(resolve, 1500))]);
                row.completed = true;
            }
            catch (e) {
                row.completed = false;
                row.errorCategory = e.name;
                row.safeDiagnostic = String(e.message).split('\n')[0].replace(/https?:[^ ]+/g, '[url]').slice(0, 150);
            }
            finally {
                clearTimeout(watchdog);
                await context.close();
                save();
            }
            console.log(JSON.stringify({ lang, completed: row.completed, landing: row.landingPath }));
        }
        report.buildEnd = build();
        assert.equal(report.buildEnd, report.buildStart);
        report.completedAt = new Date().toISOString();
        report.browserClosed = true;
        report.summary = { cases: report.cases.length, completed: report.cases.filter(row => row.completed).length, correctLandings: report.cases.filter(row => row.landingMatches).length };
        save();
        if (report.cases.some(row => !row.completed))
            process.exitCode = 1;
    }
    finally {
        await browser?.close();
    }
})().catch(e => { report.fatalCategory = e.name; save(); process.exitCode = 1; });
