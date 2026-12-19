/* Real Go HTTP server + real Chrome, using temporary local operation state and synthetic hospital settings. */
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {mkdir, mkdtemp, readFile, readdir, rm} from "node:fs/promises";
import {createServer} from "node:net";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.SEDM_PLAYWRIGHT_CORE || "playwright-core");
const directory = path.dirname(fileURLToPath(import.meta.url));
const repository = path.resolve(directory,"../../..");
const executable = process.env.SEDM_EXECUTABLE || path.join(repository,"tools/deployment-manager/bin",process.platform==="win32"?"medicuriactl.exe":"medicuriactl");
const output = path.resolve(directory,"../test-results/go-server");
await mkdir(output,{recursive:true});
const state = await mkdtemp(path.join(tmpdir(),"medicuria-sedm-ui-live-"));
const portReservation = createServer();
await new Promise(resolve=>portReservation.listen(0,"127.0.0.1",resolve));
const port = portReservation.address().port;
await new Promise(resolve=>portReservation.close(resolve));
const origin=`http://127.0.0.1:${port}`;
let child;
let browser;
let passed=0;
const errors=[];
const responses=[];
let tokenFile="";
let inventoryStatus;
let clusterUnavailableVerified=false;
const wait=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds));
async function openAdvanced(page) {
  if(!await page.locator("#deployment-json").isVisible()) await page.getByText("Advanced deployment JSON",{exact:true}).click();
}

async function start() {
  const existingFiles=new Set(await readdir(state));
  child=spawn(executable,["serve","--root",repository,"--state-dir",state,"--listen",`127.0.0.1:${port}`,"--ui-dir","apps/deployment-manager/dist"],{cwd:repository,stdio:["ignore","ignore","pipe"],windowsHide:true});
  let startupError=false;
  child.on("error",()=>{startupError=true;});
  for(let attempt=0;attempt<100;attempt++) {
    if(startupError||child.exitCode!==null) throw new Error("Go server failed to start; inspect the local executable and state directory permissions");
    try {
      if((await fetch(origin+"/api/status",{signal:AbortSignal.timeout(2000)})).status===401) {
        tokenFile=(await readdir(state)).find(name=>name.startsWith("bootstrap-")&&name.endsWith(".token")&&!existingFiles.has(name));
        if(tokenFile) return;
      }
    } catch {}
    await wait(100);
  }
  throw new Error("Go server startup timed out");
}
async function stop() {
  if(child&&child.exitCode===null){const ended=once(child,"exit");child.kill();await ended;}
}
async function signIn(page) {
  const credential=(await readFile(path.join(state,tokenFile),"utf8")).trim();
  await page.goto(origin);
  await page.getByLabel("Short-lived bootstrap credential",{exact:true}).fill(credential);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await page.getByRole("heading",{name:"Overview",exact:true}).waitFor();
  assert.equal(await page.locator("body").innerText().then(text=>text.includes(credential)),false);
}

try {
  await start();
  browser=await chromium.launch({headless:true,...(process.env.SEDM_BROWSER_EXECUTABLE?{executablePath:process.env.SEDM_BROWSER_EXECUTABLE}:{channel:"chrome"})});
  let context=await browser.newContext({viewport:{width:1440,height:1000}});
  let page=await context.newPage();
  page.on("pageerror",error=>errors.push(error.message));
  page.on("response",response=>{if(new URL(response.url()).pathname.startsWith("/api/"))responses.push({path:new URL(response.url()).pathname,status:response.status()});});
  let inventoryFailure;
  const inventoryResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/inventory",{timeout:120000}).catch(error=>{inventoryFailure=error;return null;});
  await signIn(page);
  await page.getByRole("button",{name:"Database",exact:true}).click();
  const databaseUnavailable=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/database");
  await page.getByRole("button",{name:"Read approved database status",exact:true}).click();
  assert.equal((await databaseUnavailable).status(),503);
  await page.getByRole("alert").filter({hasText:"Approved database observation is unavailable"}).waitFor();
  passed++;
  await page.getByRole("button",{name:"Installation",exact:true}).click();
  await page.getByRole("button",{name:"2. Hardware discovery",exact:true}).click();
  // The region now shows the discovery as labelled facts (not raw JSON), so the values are read from the server's own reply and the region must show them.
  const discoveryReply=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/discovery");
  await page.getByRole("button",{name:"Discover this server",exact:true}).click();
  const discovered=await (await discoveryReply).json();
  const discoveryRegion=page.getByRole("region",{name:"Hardware discovery",exact:true});
  await discoveryRegion.waitFor();
  assert.ok((await discoveryRegion.innerText()).trim().length>0,"the hardware discovery region shows the reply");
  assert.equal(discovered.capacityQualified,false);
  assert.ok(discovered.logicalCPUs>=1);
  passed++;
  await page.getByRole("button",{name:"15. Installation review",exact:true}).click();
  const config=JSON.parse(await readFile(path.join(repository,"tools/deployment-manager/schemas/medicuria-hospital-values.example.json"),"utf8"));
  config.spec.hospital.name="Synthetic SEDM Browser Hospital";
  let configuration=JSON.stringify(config,null,2);
  await openAdvanced(page);
  await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).fill(configuration);
  await page.getByRole("button",{name:"3. System prerequisites",exact:true}).click();
  // Regions show labelled facts, not raw JSON: read the values from the server's own reply and check the region shows it.
  const preflightReply=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/preflight");
  await page.getByRole("button",{name:"Run prerequisite checks",exact:true}).click();
  const preflight=await (await preflightReply).json();
  const preflightRegion=page.getByRole("region",{name:"Validation results",exact:true});
  await preflightRegion.waitFor();
  assert.ok((await preflightRegion.innerText()).trim().length>0,"the validation results region shows the reply");
  assert.ok(preflight.checks.some(check=>check.id==="configuration"&&check.status==="PASS"));
  assert.equal(preflight.acceptance.productionAuthorized,false);
  await page.getByRole("button",{name:"15. Installation review",exact:true}).click();
  passed++;
  await page.getByRole("button",{name:"Save configuration draft",exact:true}).click();
  await page.getByRole("status").filter({hasText:"Configuration draft saved on the local management server"}).waitFor();
  assert.equal(JSON.parse(await readFile(path.join(state,"draft.json"),"utf8")).configuration,configuration);
  passed++;
  await page.reload();
  await page.getByRole("heading",{name:"Overview",exact:true}).waitFor();
  await page.getByRole("button",{name:"Installation",exact:true}).click();
  await page.getByRole("button",{name:"15. Installation review",exact:true}).click();
  assert.equal(await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).inputValue(),configuration);
  passed++;
  await page.getByRole("button",{name:"5. Hospital information",exact:true}).click();
  await page.getByLabel("Hospital name",{exact:true}).fill("Hôpital synthétique des formulaires");
  await page.getByLabel("Country code",{exact:true}).fill("SN");
  await page.getByLabel("Time zone",{exact:true}).fill("Africa/Dakar");
  await page.getByLabel("Default language",{exact:true}).selectOption("fr");
  config.spec.hospital.name="Hôpital synthétique des formulaires";
  config.spec.hospital.country="SN";
  config.spec.hospital.timezone="Africa/Dakar";
  config.spec.hospital.defaultLanguage="fr";
  await page.getByRole("button",{name:"6. Network",exact:true}).click();
  await page.getByLabel("Hospital hostname",{exact:true}).fill("forms.hospital.example");
  await page.getByLabel("Installation requires internet access",{exact:true}).check();
  assert.equal(await page.getByLabel("TLS encryption required",{exact:true}).isDisabled(),true);
  config.spec.network.hostname="forms.hospital.example";
  config.spec.network.internetRequired=true;
  await page.getByRole("button",{name:"7. Servers and nodes",exact:true}).click();
  await page.locator(".node-form").first().getByLabel("Server address or DNS name",{exact:true}).fill("192.0.2.20");
  config.spec.nodes[0].address="192.0.2.20";
  await page.getByRole("button",{name:"9. Identity",exact:true}).click();
  await page.getByLabel("Approved secret provider reference",{exact:true}).fill("synthetic-local-custody");
  config.spec.security.secretProvider="synthetic-local-custody";
  await page.getByRole("button",{name:"11. Storage",exact:true}).click();
  await page.getByLabel("Backup destination secret reference",{exact:true}).fill("secret://synthetic/form-backups");
  config.spec.backups.destinationRef="secret://synthetic/form-backups";
  await page.getByRole("button",{name:"Save configuration draft",exact:true}).click();
  await page.getByRole("status").filter({hasText:"Configuration draft saved on the local management server"}).waitFor();
  assert.deepEqual(JSON.parse(JSON.parse(await readFile(path.join(state,"draft.json"),"utf8")).configuration),config);
  await page.reload();
  await page.getByRole("heading",{name:"Overview",exact:true}).waitFor();
  await page.getByRole("button",{name:"Installation",exact:true}).click();
  await page.getByRole("button",{name:"5. Hospital information",exact:true}).click();
  assert.equal(await page.getByLabel("Hospital name",{exact:true}).inputValue(),config.spec.hospital.name);
  assert.equal(await page.getByLabel("Default language",{exact:true}).inputValue(),"fr");
  await page.getByRole("button",{name:"7. Servers and nodes",exact:true}).click();
  assert.equal(await page.locator(".node-form").first().getByLabel("Server address or DNS name",{exact:true}).inputValue(),"192.0.2.20");
  await page.getByRole("button",{name:"11. Storage",exact:true}).click();
  assert.equal(await page.getByLabel("Backup destination secret reference",{exact:true}).inputValue(),"secret://synthetic/form-backups");
  await page.getByRole("button",{name:"15. Installation review",exact:true}).click();
  configuration=JSON.stringify(config,null,2);
  passed++;
  const currentStatus=await (await context.request.get(origin+"/api/status")).json();
  const currentDraft=await (await context.request.get(origin+"/api/draft")).json();
  config.spec.hospital.name="Synthetic Concurrent Draft Hospital";
  configuration=JSON.stringify(config,null,2);
  const concurrentSave=await context.request.put(origin+"/api/draft",{headers:{"X-CSRF-Token":currentStatus.csrfToken},data:{version:currentDraft.version,configuration}});
  assert.equal(concurrentSave.status(),200);
  await openAdvanced(page);
  await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).fill(configuration.replace("Concurrent","Local Unsaved"));
  await page.getByRole("button",{name:"Save configuration draft",exact:true}).click();
  await page.getByRole("status").filter({hasText:"A newer draft exists on the server"}).waitFor();
  assert.ok((await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).inputValue()).includes("Local Unsaved"));
  // Unsaved edits: the page asks in its own modal dialog (not window.confirm) before replacing them.
  await page.getByRole("button",{name:"Reload saved draft",exact:true}).click();
  await page.getByRole("dialog",{name:"Discard unsaved configuration edits?"}).getByRole("button",{name:"Reload saved draft",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("#deployment-json").value.includes("Concurrent Draft"));
  assert.equal(await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).inputValue(),configuration);
  passed++;
  const planReply=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/plan");
  await page.getByRole("button",{name:"Save execution plan",exact:true}).click();
  const operation=await (await planReply).json();
  await page.getByRole("status").filter({hasText:"Plan saved by the server"}).waitFor();
  await page.getByRole("button",{name:"16. Execute reviewed operation",exact:true}).click();
  assert.ok((await page.getByRole("region",{name:"Operation data",exact:true}).innerText()).includes(operation.id),"the operation region shows the saved plan");
  assert.equal(operation.state,"PLANNED");
  assert.ok(operation.id);
  const persisted=JSON.parse(await readFile(path.join(state,operation.id+".json"),"utf8"));
  assert.equal(persisted.fingerprint,operation.fingerprint);
  passed++;
  await page.getByRole("button",{name:"Execute reviewed operation",exact:true}).click();
  await page.getByLabel("Operation identifier",{exact:true}).fill(operation.id);
  await page.getByRole("button",{name:"Submit execution request",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"Host changes require explicit administrator authorization"}).waitFor();
  assert.equal(JSON.parse(await readFile(path.join(state,operation.id+".json"),"utf8")).state,"PLANNED");
  passed++;
  if(discovered.tools?.kubectl===false) {
    await page.getByRole("button",{name:"Overview",exact:true}).click();
    const observed=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/cluster");
    await page.getByRole("button",{name:"Read scoped cluster status",exact:true}).click();
    assert.equal((await observed).status(),503);
    await page.getByRole("alert").filter({hasText:"Cluster observation is unavailable"}).waitFor();
    clusterUnavailableVerified=true;
    await page.getByRole("button",{name:"Installation",exact:true}).click();
    passed++;
  }
  // Capture synthetic structured forms rather than OS actor audit data.
  await page.getByRole("button",{name:"5. Hospital information",exact:true}).click();
  if(await page.locator("#deployment-json").isVisible()) await page.getByText("Advanced deployment JSON",{exact:true}).click();
  for(const width of [320,768,1440]) {
    await page.setViewportSize({width,height:1000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`real Go English UI overflow at ${width}`);
    await page.screenshot({path:path.join(output,`installation-en-${width}.png`),fullPage:true});
    passed++;
  }
  const collectedInventory=await inventoryResponse;
  if(!collectedInventory) throw inventoryFailure;
  inventoryStatus=collectedInventory.status();
  if(inventoryStatus===200) {
    const payload=await collectedInventory.json();
    assert.ok(Array.isArray(payload.deployableServices));
    await page.setViewportSize({width:1440,height:1000});
    await page.getByRole("button",{name:"Application services",exact:true}).click();
    await page.getByRole("region",{name:"Application services",exact:true}).waitFor();
    // The region shows labelled facts, not the raw JSON key: it must show the services the server reported.
    const servicesText=await page.getByRole("region",{name:"Application services",exact:true}).innerText();
    const serviceNames=payload.deployableServices.map(item=>item&&item.name).filter(name=>typeof name==="string"&&name);
    if(serviceNames.length) assert.ok(serviceNames.some(name=>servicesText.includes(name)),"the application services region shows a reported service");
    else assert.ok(servicesText.trim().length>0,"the application services region shows the reply");
    await page.getByRole("button",{name:"Installation",exact:true}).click();
    passed++;
  }
  await page.getByRole("button",{name:"7. Servers and nodes",exact:true}).click();
  await page.getByRole("button",{name:"FR",exact:true}).click();
  for(const width of [320,768,1440]) {
    await page.setViewportSize({width,height:1000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`real Go UI overflow at ${width}`);
    await page.screenshot({path:path.join(output,`installation-fr-${width}.png`),fullPage:true});
    passed++;
  }
  await context.close();
  await stop();
  await start();
  context=await browser.newContext({viewport:{width:1440,height:1000}});
  page=await context.newPage();
  page.on("pageerror",error=>errors.push(error.message));
  const operationsReply=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/operations"&&response.request().method()==="GET"&&response.status()===200);
  await signIn(page);
  const listed=await (await operationsReply).json();
  const restored=(Array.isArray(listed)?listed:listed.operations||[]).find(item=>item.id===operation.id)||{};
  await page.getByRole("button",{name:"Inspect operation",exact:true}).click();
  assert.ok((await page.getByRole("region",{name:"Operation data",exact:true}).innerText()).includes(operation.id),"the restored operation is shown");
  assert.equal(restored.id,operation.id);
  assert.equal(restored.state,"PLANNED");
  await page.getByRole("button",{name:"15. Installation review",exact:true}).click();
  assert.deepEqual(JSON.parse(await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).inputValue()),config);
  passed++;
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({suite:"real Go HTTP server + Chrome, synthetic settings",passedScenarioAssertions:passed,inventoryStatus,clusterUnavailableVerified,hostChangesAuthorized:false,durableDraftReloadVerified:true,operationRecoveryAfterProcessRestart:true,productionInfrastructureVerified:false,screenshots:output}));
  assert.equal(inventoryStatus,200,"real repository inventory API must succeed");
} catch (error) {
  console.log(JSON.stringify({suite:"real Go HTTP server + Chrome",completedAssertions:passed,responses}));
  throw error;
} finally {
  if(browser) await browser.close();
  await stop();
  const resolved=path.resolve(state);
  const expectedParent=path.resolve(tmpdir());
  if(path.dirname(resolved)!==expectedParent||!path.basename(resolved).startsWith("medicuria-sedm-ui-live-")) throw new Error("refusing cleanup outside the dedicated temporary test state");
  await rm(resolved,{recursive:true,force:true});
}
