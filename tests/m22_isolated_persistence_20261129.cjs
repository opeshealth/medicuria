// Normal existing stores-clerk flow; only a disposable quarantined stationery item.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH);
const retryMode = process.env.MEDICURIA_M22_RETRY_PROOF === '1';
const folder = path.resolve(process.env.MEDICURIA_ISOLATED_FORM_DIR || '');
assert.match(path.basename(folder), retryMode ? /^medicuria-(?:m31-edit|additional-form)-[a-f0-9]{10}$/ : /^medicuria-additional-form-[a-f0-9]{10}$/);
assert.equal(process.env.MEDICURIA_ISOLATED_FORM_GO, retryMode ? 'OWN-DISPOSABLE-M22-CREATE-RETRY-ONLY' : 'OWN-DISPOSABLE-M22-ONLY');
assert.ok(!folder.startsWith(path.resolve(process.cwd()) + path.sep));
assert.equal(require(path.join(process.env.PLAYWRIGHT_CORE_PATH, 'package.json')).version, '1.56.1');
assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'compose.json'))).name, path.basename(folder));
const origin = 'https://web-synthetic.test:21443';
const journal = { mode: retryMode ? 'confirmed-create-retry' : 'ordinary-create', project: path.basename(folder), stage: 'prepared', checks: [], requests: [], result: 'NOT_STARTED', executedSha256: crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex') };
const record = stage => { journal.stage = stage; fs.writeFileSync(path.join(folder, retryMode ? 'm22-retry-journal.json' : 'chrome-host-journal.json'), JSON.stringify(journal, null, 2)); console.log(stage); };
const pass = name => { journal.checks.push(name); record(name); };
const bounded = (promise, label) => { let timer; return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Error(label + ' timed out')), 30000); })]).finally(() => clearTimeout(timer)); };
(async () => {
    let context, cdp;
    try {
        record('launching fresh native Chrome M22 profile');
        context = await chromium.launchPersistentContext(path.join(folder, retryMode ? 'chrome-profile-m22-retry' : 'chrome-profile-m22'), { headless: true, timeout: 30000, ignoreHTTPSErrors: false, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--host-resolver-rules=MAP web-synthetic.test:21443 127.0.0.1:21443, MAP oidc-synthetic.test:443 127.0.0.1:21444'] });
        journal.browserVersion = context.browser()?.version() || 'unknown';
        const page = await context.newPage();
        page.setDefaultTimeout(30000);
        page.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/operations/proxy/M22/items') {
            journal.requests.push(request.postDataJSON());
            record('M22 visible create request recorded');
        } });
        await page.goto(origin + '/login');
        pass('strict HTTPS login');
        await page.goto(origin + '/api/operations/auth/start');
        const account = page.locator('button[data-persona="storesclerk"]');
        await account.waitFor({ state: 'attached' });
        if (!await account.isVisible())
            await page.locator('details summary').click();
        await account.click();
        await page.waitForURL(url => url.pathname.startsWith('/workforce'));
        pass('normal existing storesclerk authorization-code sign-in');
        await page.goto(origin + '/workforce/stores/stores-inventory?lang=en');
        const form = page.locator('form:has(input[name="title"])');
        await page.locator('[data-open-create]').click();
        await form.waitFor();
        const title = 'SYNTHETIC-ISOLATED-STATIONERY-RETRY-' + crypto.randomUUID();
        journal.title = title;
        await form.locator('input[name="title"]').fill(title);
        await form.locator('select[name="stockClass"]').selectOption('STATIONERY');
        if (retryMode) {
            cdp = await context.newCDPSession(page);
            let resolveDrop, rejectDrop;
            const dropped = new Promise((resolve, reject) => { resolveDrop = resolve; rejectDrop = reject; });
            dropped.catch(() => { });
            let armed = true;
            cdp.on('Fetch.requestPaused', async (event) => { try {
                if (armed && event.request.method === 'POST') {
                    armed = false;
                    assert.equal(event.responseStatusCode, 201);
                    const data = await cdp.send('Fetch.getResponseBody', { requestId: event.requestId });
                    const receipt = JSON.parse(data.base64Encoded ? Buffer.from(data.body, 'base64').toString('utf8') : data.body);
                    assert.equal(receipt.status, 'QUARANTINED');
                    assert.equal(receipt.version, 1);
                    assert.equal(receipt.fields.stockClass, 'STATIONERY');
                    journal.lostReceipt = { status: 201, receipt, payload: JSON.parse(event.request.postData) };
                    record('real committed201 receipt captured before deliberate delivery failure');
                    await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'Failed' });
                    resolveDrop();
                }
                else
                    await cdp.send('Fetch.continueResponse', { requestId: event.requestId });
            }
            catch (error) {
                journal.interceptionError = error.message;
                record('interception failed; no automatic mutation retry');
                rejectDrop(error);
            } });
            await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/operations/proxy/M22/items', requestStage: 'Response' }] });
            await form.locator('button[type="submit"]').click();
            await bounded(dropped, 'committed create receipt interception');
            await cdp.send('Fetch.disable');
            await cdp.detach();
            cdp = null;
            await page.getByRole('alert').filter({ hasText: 'Save not confirmed.' }).waitFor();
            assert.equal(await form.locator('input[name="title"]').inputValue(), title);
            assert.equal(await form.locator('select[name="stockClass"]').inputValue(), 'STATIONERY');
            pass('lost receipt retains unchanged input and does not display false success');
            const committed = await page.evaluate(async () => { const response = await fetch('/api/operations/proxy/M22/items?limit=100', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }); return { status: response.status, items: await response.json() }; });
            assert.equal(committed.status, 200);
            assert.ok(Array.isArray(committed.items));
            const matches = committed.items.filter(item => item.fields.title === title);
            assert.equal(matches.length, 1);
            assert.equal(matches[0].id, journal.lostReceipt.receipt.id);
            assert.equal(matches[0].version, 1);
            journal.committedBeforeRetry = true;
            pass('normal authorized GET proves exactly one committed item before retry');
            const pending = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/operations/proxy/M22/items');
            await form.locator('button[type="submit"]').click();
            const response = await pending;
            assert.equal(response.status(), 201);
            const receipt = await response.json();
            assert.equal(receipt.id, journal.lostReceipt.receipt.id);
            assert.equal(receipt.version, 1);
            assert.equal(receipt.status, 'QUARANTINED');
            assert.equal(journal.requests.length, 2);
            assert.deepEqual(journal.requests[0], journal.requests[1]);
            journal.receipt = receipt;
            journal.sameOriginalCommandId = true;
            pass('ordinary unchanged UI retry returns original item version1 with exact original commandId');
        }
        else {
            const pending = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/operations/proxy/M22/items');
            await form.locator('button[type="submit"]').click();
            const response = await pending;
            assert.equal(response.status(), 201);
            const receipt = await response.json();
            assert.equal(receipt.status, 'QUARANTINED');
            assert.equal(receipt.version, 1);
            assert.equal(receipt.fields.stockClass, 'STATIONERY');
            journal.receipt = receipt;
            pass('ordinary visible stationery save accepted QUARANTINED version1');
        }
        await page.getByRole('heading', { name: title, exact: true }).waitFor();
        await page.goto(origin + '/workforce/stores/stock-transfer-and-return?lang=en');
        await page.goto(origin + '/workforce/stores/stores-inventory?lang=en');
        await page.getByRole('button').filter({ hasText: title }).first().click();
        await page.getByRole('heading', { name: title, exact: true }).waitFor();
        pass('leave and return preserves saved record');
        await page.reload();
        await page.getByRole('button').filter({ hasText: title }).first().click();
        await page.getByRole('heading', { name: title, exact: true }).waitFor();
        const after = await page.evaluate(async () => { const response = await fetch('/api/operations/proxy/M22/items?limit=100', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }); return { status: response.status, items: await response.json() }; });
        assert.equal(after.status, 200);
        assert.equal(after.items.filter(item => item.fields.title === title).length, 1);
        pass('full reload reads exactly one quarantined stationery item');
        journal.result = retryMode ? 'PASS_M22_CONFIRMED_CREATE_RETRY' : 'PASS_VISIBLE_SAVE_NAVIGATION_RELOAD';
    }
    catch (error) {
        journal.result = 'FAILED';
        journal.error = error.message.slice(0, 1000);
        process.exitCode = 1;
    }
    finally {
        record('closing private browser; never retry an unknown mutation');
        if (cdp)
            await cdp.send('Fetch.disable').catch(() => { });
        if (context)
            await context.close();
        journal.privateBrowserClosed = true;
        record('finished');
    }
})().catch(error => { journal.result = 'FAILED'; journal.error = error.message.slice(0, 1000); record('fatal'); process.exitCode = 1; });
