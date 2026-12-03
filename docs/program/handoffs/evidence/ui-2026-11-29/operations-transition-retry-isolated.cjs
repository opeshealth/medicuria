// Isolated synthetic generic transition baseline. No approvals, orders, stock proofs or live records.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH);
const folder = path.resolve(process.env.former-product_TRANSITION_FIXTURE || '');
assert.match(path.basename(folder), /^former-product-transition-retry-[a-f0-9]{10}$/);
assert.equal(process.env.former-product_TRANSITION_GO, 'OWN-DISPOSABLE-M21-SUBMIT-ONLY');
assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'compose.json'))).name, path.basename(folder));
const finalUi=process.env.former-product_TRANSITION_FINAL_UI==='1';
const origin = 'https://web-synthetic.test:21443', journal = { project: path.basename(folder), stage: 'prepared', checks: [], posts: [], domainWrites: 0, executedSha256: crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex') };
const record = stage => { journal.stage = stage; fs.writeFileSync(path.join(folder, 'transition-journal.json'), JSON.stringify(journal, null, 2)); console.log(stage); };
const pass = name => { journal.checks.push(name); record(name); };
const bounded = (promise, label) => { let timer; return Promise.race([promise, new Promise((_, reject) => timer = setTimeout(() => reject(Error(label + ' timed out')), 30000))]).finally(() => clearTimeout(timer)); };
(async () => {
    let context, cdp;
    try {
        context = await chromium.launchPersistentContext(path.join(folder, 'chrome-profile-transition'), { headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', ignoreHTTPSErrors: false, args: ['--host-resolver-rules=MAP web-synthetic.test:21443 127.0.0.1:21443, MAP oidc-synthetic.test:443 127.0.0.1:21444'] });
        await context.route('**/*', route => { const request = route.request(), u = new URL(request.url()); if (request.method() === 'POST' && u.origin === origin && !u.pathname.includes('/auth/')) {
            const payload = request.postDataJSON();
            const permitted = u.pathname === '/api/operations/proxy/M21/items' || /^\/api\/operations\/proxy\/M21\/procurement\/[a-f0-9-]{36}\/lines$/.test(u.pathname) || /^\/api\/operations\/proxy\/M21\/items\/[a-f0-9-]{36}\/transitions$/.test(u.pathname) && payload.action === 'SUBMIT';
            assert.equal(permitted, true, 'Only isolated create, line and submit allowed');
            journal.posts.push({ path: u.pathname, payload, sentAt:Date.now() });
            journal.domainWrites++;
            record('authorized isolated form request');
        } return route.continue(); });
        const page = await context.newPage();
        page.setDefaultTimeout(60000);
        page.setDefaultNavigationTimeout(60000);
        page.on('dialog', dialog => dialog.accept());
        if (process.env.former-product_TRANSITION_RESUME_NORMAL_SESSION !== '1') {
        await page.goto(origin + '/login', {waitUntil:'domcontentloaded'});
        await page.locator('button[data-demo-role="procurement"]').waitFor({state:'attached'});
        pass('normal strict TLS login');
        await page.goto(origin + '/api/operations/auth/start', {waitUntil:'domcontentloaded'});
        const account = page.locator('button[data-persona="procurement"]');
        await account.waitFor({ state: 'attached' });
        if (!await account.isVisible())
            await account.locator('xpath=ancestor::details[1]').locator('summary').click();
        await account.click();
        await page.waitForURL(u => u.pathname.startsWith('/workforce'), {waitUntil:'domcontentloaded'});
        pass('existing normal procurement OIDC session');
        } else {
            journal.normalSessionProvenance='Only own profile produced by prior recorded normal procurement OIDC; no token injection/session copy';
        }
        await page.goto(origin + '/workforce/clinical/M21-S02?lang=en', {waitUntil:'domcontentloaded'});
        const admission=await page.evaluate(async()=>{const response=await fetch('/api/operations/proxy/M21/items?limit=50');return response.status;});
        assert.equal(admission,200,'Existing session must pass actual server grant admission');
        pass('normal existing session reauthorized by actual domain GET200');
        const create = page.locator('form:has(input[name="title"])');
        await create.waitFor();
        const title = 'SYNTHETIC-OFFICE-REQUEST-' + crypto.randomUUID();
        journal.title = title;
        const fields = { title, supplierRef: crypto.randomUUID(), amountMinor: '1', currency: 'XAF', costCentre: 'SYNTHETIC_OFFICE', description: 'Anonymous stationery request; isolated test only' };
        for (const [key, value] of Object.entries(fields))
            await create.locator('[name="' + key + '"]').fill(value);
        const creation = page.waitForResponse(r => new URL(r.url()).pathname === '/api/operations/proxy/M21/items' && r.request().method() === 'POST');
        await create.locator('button[type="submit"]').click();
        const created = await creation;
        const creationBody=await created.json();
        journal.creation={status:created.status(),code:typeof creationBody.error==='string'?creationBody.error:undefined,durationMs:Date.now()-journal.posts[0].sentAt};
        record('actual ordinary create response captured');
        assert.equal(created.status(),201);
        const item=creationBody;
        assert.equal(item.status, 'DRAFT');
        assert.equal(item.version, 1);
        journal.item = { id: item.id, cell: item.cell, facility: item.facility };
        pass('one ordinary nonclinical draft created');
        const detail = page.locator('section[aria-labelledby="record-detail-heading"]');
        await detail.waitFor();
        const line = detail.locator('form').filter({ has: page.getByRole('button', { name: 'Add line', exact: true }) });
        await line.waitFor();
        await line.getByLabel('Description', { exact: true }).fill('SYNTHETIC office paper');
        await line.getByLabel('Quantity', { exact: true }).fill('1');
        await line.getByLabel('Unit price (minor units)', { exact: true }).fill('1');
        const lines = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/lines') && r.request().method() === 'POST');
        await line.getByRole('button', { name: 'Add line', exact: true }).click();
        const lineReceipt = await lines;
        assert.equal(lineReceipt.status(), 201);
        pass('ordinary requisition line reconciles declared amount');
        const stale = await context.newPage();
        stale.on('dialog', dialog => dialog.accept());
        await stale.goto(origin + '/workforce/clinical/M21-S02?lang=en', {waitUntil:'domcontentloaded'});
        await stale.getByRole('button').filter({ hasText: title }).first().click();
        await stale.locator('#change-M21-description').fill('SYNTHETIC stale unfinished text');
        await page.locator('#change-M21-description').fill('SYNTHETIC committed transition text');
        const submit = detail.getByRole('button', { name: 'SUBMIT', exact: true });
        await submit.waitFor();
        cdp = await context.newCDPSession(page);
        let resolveDrop, rejectDrop;
        const dropped = new Promise((resolve, reject) => { resolveDrop = resolve; rejectDrop = reject; });
        dropped.catch(() => { });
        let armed = true;
        cdp.on('Fetch.requestPaused', async (event) => { try {
            if (armed && event.request.method === 'POST') {
                armed = false;
                assert.equal(event.responseStatusCode, 200);
                const body = await cdp.send('Fetch.getResponseBody', { requestId: event.requestId });
                const receipt = JSON.parse(body.base64Encoded ? Buffer.from(body.body, 'base64').toString('utf8') : body.body);
                assert.equal(receipt.status, 'SUBMITTED');
                assert.equal(receipt.version, 2);
                journal.lostReceipt = { status: 200, receipt, payload: JSON.parse(event.request.postData) };
                record('actual committed transition receipt captured before delivery loss');
                await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'Failed' });
                resolveDrop();
            }
            else
                await cdp.send('Fetch.continueResponse', { requestId: event.requestId });
        }
        catch (error) {
            rejectDrop(error);
        } });
        await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/operations/proxy/M21/items/' + item.id + '/transitions', requestStage: 'Response' }] });
        await submit.click();
        await bounded(dropped, 'transition receipt');
        await cdp.send('Fetch.disable');
        await cdp.detach();
        cdp = null;
        await page.waitForFunction(finalUi=>document.body.textContent.includes(finalUi?'Request outcome not confirmed.':'Request not completed:'),finalUi);
        assert.equal(await page.locator('#change-M21-description').inputValue(), 'SYNTHETIC committed transition text');
        pass('lost receipt retains unfinished editor and reports uncertainty');
        const read = await page.evaluate(async (id) => { const r = await fetch('/api/operations/proxy/M21/items/' + id); return { status: r.status, item: await r.json() }; }, item.id);
        assert.equal(read.status, 200);
        assert.equal(read.item.version, 2);
        assert.equal(read.item.status, 'SUBMITTED');
        journal.authorizedReadback = { status: read.status, version: read.item.version, state: read.item.status };
        pass('normal authorized GET reconciles server commit before retry');
        const retry = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/transitions') && r.request().method() === 'POST');
        if(finalUi)await detail.getByRole('button',{name:'Retry submitted request',exact:true}).click();else await submit.click();
        const retryResponse = await retry;
        journal.retry = { status: retryResponse.status(), body: await retryResponse.json() };
        const transitionPosts=journal.posts.filter(p=>p.path.endsWith('/transitions'));
        assert.equal(transitionPosts[1].payload.expectedVersion,1);
        if(finalUi){
            assert.equal(journal.retry.status,200);
            assert.equal(journal.retry.body.version,2);
            assert.deepEqual(transitionPosts[0].payload,transitionPosts[1].payload);
            pass('final ordinary retry reuses exact original command and confirms one v2');
        }else{
            assert.equal(journal.retry.status,403);assert.equal(journal.retry.body.error,'transition_denied');
            assert.notEqual(transitionPosts[0].payload.commandId,transitionPosts[1].payload.commandId);
            assert.equal(await page.locator('#change-M21-description').inputValue(),'SYNTHETIC committed transition text');
            pass('baseline ordinary retry uses a new key and is refused after known commit');
        }
        const staleResponse = stale.waitForResponse(r => new URL(r.url()).pathname.endsWith('/transitions') && r.request().method() === 'POST');
        await stale.getByRole('button', { name: 'SUBMIT', exact: true }).click();
        const staleReceipt = await staleResponse;
        journal.stale = { status: staleReceipt.status(), body: await staleReceipt.json() };
        assert.equal(journal.stale.status, 403);
        assert.equal(journal.stale.body.error, "transition_denied");
        assert.equal(await stale.locator('#change-M21-description').inputValue(), 'SYNTHETIC stale unfinished text');
        pass('stale second-tab submission refused without losing input');
        await page.reload({waitUntil:'domcontentloaded'});
        await page.getByRole('button').filter({ hasText: title }).first().click();
        await page.locator('#record-detail-heading').waitFor();
        const reload = await page.evaluate(async (id) => { const r = await fetch('/api/operations/proxy/M21/items/' + id); return { status: r.status, item: await r.json() }; }, item.id);
        assert.equal(reload.status, 200);
        assert.equal(reload.item.version, 2);
        assert.equal(reload.item.fields.description, 'SYNTHETIC committed transition text');
        journal.finalReadback = { status: reload.status, version: reload.item.version, state: reload.item.status, descriptionMatches: true };
        pass('full reload preserves one submitted version and committed field');
        journal.result = finalUi?'FINAL_UI_ORIGINAL_KEY_REPLAY_AND_RELOAD_CONFIRMED':'BASELINE_RETRY_DEFECT_REPRODUCED_WITH_REAL_SERVICE';
        record('browser proof complete');
    }
    catch (error) {
        journal.result = 'FAILED_OR_BLOCKED';
        journal.error = String(error.message).replace(/https?:[^ ]+/g, '[url]').slice(0, 250);
        record('stopped; reconcile private journal before further mutation');
        process.exitCode = 1;
    }
    finally {
        await cdp?.detach().catch(() => { });
        await context?.close();
        journal.browserClosed = true;
        record('private browser closed');
    }
})();
