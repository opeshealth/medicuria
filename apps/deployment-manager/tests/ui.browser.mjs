/* UI-only integration fixture. This does not verify a live infrastructure installation. */
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile, mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.SEDM_PLAYWRIGHT_CORE || "playwright-core");
const directory = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(directory, "../dist");
const output = path.resolve(directory, "../test-results/browser");
await mkdir(output, {recursive:true});
const credential = "synthetic-ui-bootstrap-only";
const csrf = "synthetic-ui-csrf-only";
const validDeployment=JSON.parse(await readFile(path.resolve(directory,"../../../tools/deployment-manager/schemas/medicuria-hospital-values.example.json"),"utf8"));
validDeployment.metadata.name="synthetic-hospital";
let expired = false, commissioned = false, plans = 0;
let operations = [];
let draft = {version:0, configuration:""};
let clusterRequests=0;
let databaseRequests=0;
const databaseViews=[];
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  function json(status, payload, headers={}) {response.writeHead(status, {"Content-Type":"application/json", "Cache-Control":"no-store", ...headers}); response.end(JSON.stringify(payload));}
  let body = "";
  for await (const chunk of request) body += chunk;
  if (url.pathname === "/api/session") {
    if (JSON.parse(body).token !== credential) return json(401, {error:"identity_denied"});
    return json(200, {csrfToken:csrf}, {"Set-Cookie":"sedm_fixture=active; Path=/; HttpOnly; SameSite=Strict"});
  }
  if (url.pathname.startsWith("/api/")) {
    if (expired || !request.headers.cookie?.includes("sedm_fixture=active")) return json(401, {error:"session_expired"});
    if (request.method === "POST" && request.headers["x-csrf-token"] !== csrf) return json(403, {error:"csrf_denied"});
    if (url.pathname === "/api/status") return json(200, {version:"synthetic-ui-fixture", commissioned, csrfToken:csrf, operations, acceptance:{productionAuthorized:false,blockers:["synthetic_fixture_requires_independent_acceptance"]}});
    if (url.pathname === "/api/inventory") return json(200, {services:[{name:"synthetic-service",port:8443}],schemas:["synthetic_schema"]});
    if (url.pathname === "/api/operations") return json(200, operations);
    if (url.pathname === "/api/cluster") {clusterRequests++;return json(503,{error:"approved_cluster_unavailable"});}
    if (url.pathname === "/api/database") {
      databaseRequests++;
      assert.deepEqual([...url.searchParams.keys()],["view"]);
      databaseViews.push(url.searchParams.get("view"));
      return json(503,{error:"approved_database_unavailable"});
    }
    if (url.pathname === "/api/draft" && request.method === "GET") return json(200, draft);
    if (url.pathname === "/api/draft" && request.method === "PUT") {
      const update=JSON.parse(body);
      if(update.version!==draft.version) return json(409,{error:"draft_version_conflict"});
      draft={version:draft.version+1,configuration:update.configuration};
      return json(200,draft);
    }
    if (url.pathname === "/api/discovery") return json(200, {cpu:{cores:4},memory:{availableBytes:0}});
    if (url.pathname === "/api/preflight") return json(200, {checks:[{id:"fixture",state:"BLOCKED",message:"No real infrastructure attached"}]});
    if (url.pathname === "/api/plan") {
      plans++;
      const operation = {id:"synthetic-operation-001",kind:"install",state:"PLANNED",fingerprint:"fixture-only",config:JSON.parse(body),steps:[{id:"validate",state:"PLANNED"}]};
      operations = [operation]; return json(201, operation);
    }
    if (url.pathname === "/api/execute") return json(403, {error:"host_changes_not_authorized"});
    if (url.pathname === "/api/cancel") {operations = operations.map(operation => ({...operation,state:"CANCELLED"})); return json(200, operations[0]);}
    return json(404, {error:"not_found"});
  }
  const files = {"/":"index.html", "/assets/app.js":"assets/app.js", "/assets/styles.css":"assets/styles.css"};
  const file = files[url.pathname] || (/^\/assets\/fonts\/inter\/InterVariable(?:-Italic)?\.woff2$/.test(url.pathname)?url.pathname.slice(1):undefined);
  if (!file) {response.writeHead(404); return response.end();}
  response.writeHead(200, {"Content-Type":file.endsWith(".js")?"text/javascript":file.endsWith(".css")?"text/css":file.endsWith(".woff2")?"font/woff2":"text/html"});
  response.end(await readFile(path.join(dist,file)));
});
await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({headless:true, ...(process.env.SEDM_BROWSER_EXECUTABLE ? {executablePath:process.env.SEDM_BROWSER_EXECUTABLE} : {channel:"chrome"})});
const errors=[];
let tests = 0;
async function openAdvanced(page) {
  if(!await page.locator("#deployment-json").isVisible()) await page.getByText("Advanced deployment JSON",{exact:true}).click();
}
async function exerciseStructuredWizard(page) {
  await page.getByRole("button",{name:"Installation",exact:true}).click();
  await page.getByRole("button",{name:"4. Deployment profile",exact:true}).click();
  await page.getByLabel("Deployment profile",{exact:true}).selectOption("enterprise-ha");
  await page.getByRole("button",{name:"5. Hospital information",exact:true}).click();
  await page.getByLabel("Hospital name",{exact:true}).fill("Hôpital synthétique des champs");
  await page.getByLabel("Country code",{exact:true}).fill("CM");
  await page.getByLabel("Time zone",{exact:true}).fill("Africa/Douala");
  await page.getByLabel("Default language",{exact:true}).selectOption("fr");
  await page.getByRole("checkbox",{name:"English",exact:true}).uncheck();
  await page.getByRole("checkbox",{name:"English",exact:true}).check();
  await page.getByRole("button",{name:"6. Network",exact:true}).click();
  await page.getByLabel("Hospital hostname",{exact:true}).fill("structured.hospital.example");
  await page.getByLabel("Installation requires internet access",{exact:true}).check();
  assert.equal(await page.getByLabel("TLS encryption required",{exact:true}).isDisabled(),true);
  tests++;
  await page.getByRole("button",{name:"7. Servers and nodes",exact:true}).click();
  await page.getByRole("button",{name:"Add server",exact:true}).click();
  let first=page.locator(".node-form").first();
  await first.getByLabel("Server name",{exact:true}).fill("synthetic-primary");
  await first.getByLabel("Server address or DNS name",{exact:true}).fill("192.0.2.10");
  await first.getByRole("checkbox",{name:"Application workload",exact:true}).check();
  await first.getByRole("checkbox",{name:"Database",exact:true}).check();
  await page.getByRole("button",{name:"Add server",exact:true}).click();
  const second=page.locator(".node-form").nth(1);
  await second.getByLabel("Server name",{exact:true}).fill("synthetic-coordinator");
  await second.getByLabel("Server address or DNS name",{exact:true}).fill("192.0.2.11");
  await second.getByRole("checkbox",{name:"Coordination",exact:true}).check();
  await second.getByRole("button",{name:"Remove server from draft",exact:true}).click();
  assert.equal(await page.locator(".node-form").count(),1);
  assert.equal(await first.getByLabel("Server name",{exact:true}).inputValue(),"synthetic-primary");
  tests++;
  await page.getByRole("button",{name:"8. Database",exact:true}).click();
  await page.getByLabel("Enable database replication",{exact:true}).check();
  await page.getByLabel("Require database high availability",{exact:true}).check();
  await page.getByRole("button",{name:"9. Identity",exact:true}).click();
  await page.getByLabel("Approved secret provider reference",{exact:true}).fill("synthetic-secret-store");
  assert.equal(await page.getByLabel("Approved local OIDC identity required",{exact:true}).isDisabled(),true);
  await page.getByRole("button",{name:"10. Encryption keys",exact:true}).click();
  assert.equal(await page.getByLabel("Production key custody required",{exact:true}).isChecked(),true);
  assert.equal(await page.getByLabel("Production key custody required",{exact:true}).isDisabled(),true);
  await page.getByRole("button",{name:"11. Storage",exact:true}).click();
  await page.getByLabel("Backup destination secret reference",{exact:true}).fill("secret://synthetic/backups");
  await page.getByLabel("Reviewed Helm values file",{exact:true}).fill("deploy/production/chart/medicuria/ci/render-values.yaml");
  await page.getByRole("button",{name:"12. Backups",exact:true}).click();
  assert.equal(await page.getByLabel("Continuous WAL archiving required",{exact:true}).isDisabled(),true);
  assert.equal(await page.getByLabel("Backup destination secret reference",{exact:true}).inputValue(),"secret://synthetic/backups");
  tests++;
  await page.getByRole("button",{name:"14. Module selection",exact:true}).click();
  assert.equal(await page.locator(".module-row").count(),40);
  assert.equal(await page.locator("#wizard-fields input").count(),0);
  await page.getByRole("button",{name:"15. Installation review",exact:true}).click();
  assert.equal(await page.locator("#deployment-json").isVisible(),false);
  await page.getByLabel("Approved Kubernetes context",{exact:true}).fill("synthetic-context");
  await page.getByLabel("Helm values SHA-256",{exact:true}).fill("1".repeat(64));
  await page.getByLabel("Approved release manifest SHA-256",{exact:true}).fill("2".repeat(64));
  await page.getByRole("button",{name:"Save configuration draft",exact:true}).click();
  await page.getByRole("status").filter({hasText:"Configuration draft saved on the local management server"}).waitFor();
  const stored=JSON.parse(draft.configuration);
  assert.equal(stored.spec.hospital.name,"Hôpital synthétique des champs");
  assert.equal(stored.spec.hospital.defaultLanguage,"fr");
  assert.equal(stored.spec.nodes[0].address,"192.0.2.10");
  assert.deepEqual(stored.spec.nodes[0].roles,["application","database"]);
  assert.equal(stored.spec.database.highAvailability,true);
  assert.equal(stored.spec.backups.destinationRef,"secret://synthetic/backups");
  assert.equal(stored.spec.installation.context,"synthetic-context");
  assert.equal(draft.configuration.includes(credential),false);
  tests++;
  await page.reload();
  await page.getByRole("heading",{name:"Overview",exact:true}).waitFor();
  await page.getByRole("button",{name:"Installation",exact:true}).click();
  await page.getByRole("button",{name:"5. Hospital information",exact:true}).click();
  assert.equal(await page.getByLabel("Hospital name",{exact:true}).inputValue(),"Hôpital synthétique des champs");
  assert.equal(await page.getByLabel("Default language",{exact:true}).inputValue(),"fr");
  await page.getByLabel("Country code",{exact:true}).fill("C");
  await page.getByRole("button",{name:"Next step",exact:true}).click();
  assert.equal(await page.getByLabel("Country code",{exact:true}).evaluate(input=>input.validity.valid),false);
  await page.getByRole("button",{name:"Reload saved draft",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Reload saved draft",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("#hospital-country").value==="CM");
  assert.equal(await page.getByLabel("Country code",{exact:true}).evaluate(input=>input.validity.valid),true);
  tests++;
  await page.getByRole("button",{name:"7. Servers and nodes",exact:true}).click();
  first=page.locator(".node-form").first();
  assert.equal(await first.getByLabel("Server address or DNS name",{exact:true}).inputValue(),"192.0.2.10");
  assert.equal(await first.getByRole("checkbox",{name:"Database",exact:true}).isChecked(),true);
  await page.getByRole("button",{name:"FR",exact:true}).click();
  await page.setViewportSize({width:320,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.getByRole("button",{name:"FR",exact:true}).click();
  await page.getByRole("button",{name:"EN",exact:true}).click();
  await page.setViewportSize({width:1440,height:1000});
  tests++;
}
try {
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole("heading",{name:"Administrator sign-in"}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.evaluate(()=>[...document.fonts].some(font=>font.family==="Inter"&&font.status==="loaded")),true,"packaged Inter loads in the deployment UI");
  await page.getByLabel("Short-lived bootstrap credential",{exact:true}).fill(credential);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await page.getByRole("heading",{name:"Overview",exact:true}).waitFor();
  assert.equal(await page.locator("body").innerText().then(text=>text.includes(credential)||text.includes(csrf)),false);
  tests++;
  assert.equal(await page.locator("nav button").count(),22);
  assert.equal(clusterRequests,0);
  assert.equal(databaseRequests,0);
  await page.reload();
  await page.getByRole("heading",{name:"Overview",exact:true}).waitFor();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("href")),"#main");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(()=>document.activeElement?.id),"main");
  tests++;
  await exerciseStructuredWizard(page);
  await page.getByRole("button",{name:"Installation",exact:true}).click();
  await page.getByRole("button",{name:"15. Installation review",exact:true}).click();
  await openAdvanced(page);
  await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).fill(JSON.stringify({kind:"HospitalDeployment",spec:{password:"synthetic-inline-secret"}}));
  await page.getByRole("button",{name:"Save execution plan",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"Inline credentials are prohibited"}).waitFor();
  assert.equal(plans,0);
  tests++;
  await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).fill(JSON.stringify(validDeployment));
  await page.getByRole("button",{name:"Save configuration draft",exact:true}).click();
  await page.getByRole("status").filter({hasText:"Configuration draft saved on the local management server"}).waitFor();
  const savedConfiguration=await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).inputValue();
  await page.reload();
  await page.getByRole("heading",{name:"Overview",exact:true}).waitFor();
  await page.getByRole("button",{name:"Installation",exact:true}).click();
  await page.getByRole("button",{name:"15. Installation review",exact:true}).click();
  assert.equal(await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).inputValue(),savedConfiguration);
  tests++;
  await openAdvanced(page);
  await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).fill(savedConfiguration.replace("synthetic-hospital","synthetic-local-edit"));
  draft={version:draft.version+1,configuration:savedConfiguration.replace("synthetic-hospital","synthetic-remote-edit")};
  await page.getByRole("button",{name:"Save configuration draft",exact:true}).click();
  await page.getByRole("status").filter({hasText:"A newer draft exists on the server"}).waitFor();
  assert.ok((await page.getByLabel("Versioned deployment specification (JSON)",{exact:true}).inputValue()).includes("synthetic-local-edit"));
  await page.getByRole("button",{name:"Reload saved draft",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Reload saved draft",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("#deployment-json").value.includes("synthetic-remote-edit"));
  tests++;
  await page.getByRole("button",{name:"Save execution plan",exact:true}).click();
  await page.getByRole("status").filter({hasText:"Plan saved by the server"}).waitFor();
  await page.getByRole("button",{name:"16. Execute reviewed operation",exact:true}).click();
  await page.getByRole("button",{name:"Execute reviewed operation",exact:true}).click();
  await page.getByRole("dialog").waitFor();
  assert.equal(await page.getByRole("button",{name:"Submit execution request",exact:true}).isEnabled(),false);
  await page.getByLabel("Operation identifier",{exact:true}).fill("synthetic-operation-001");
  await page.getByRole("button",{name:"Submit execution request",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"Host changes require explicit administrator authorization"}).waitFor();
  assert.equal(operations[0].state,"PLANNED");
  tests++;
  assert.equal(await page.getByRole("dialog").count(),0);
  await page.getByRole("button",{name:"Overview",exact:true}).click();
  await page.getByRole("button",{name:"Read scoped cluster status",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"approved_cluster_unavailable"}).waitFor();
  assert.equal(clusterRequests,1);
  await page.getByRole("button",{name:"Database",exact:true}).click();
  await page.getByRole("button",{name:"Read approved database status",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"approved_database_unavailable"}).waitFor();
  await page.getByRole("button",{name:"Verify database security metadata",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"approved_database_unavailable"}).waitFor();
  await page.getByRole("button",{name:"Replication",exact:true}).click();
  await page.getByRole("button",{name:"Read approved replication status",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"approved_database_unavailable"}).waitFor();
  assert.deepEqual(databaseViews,["status","verify","replication"]);
  assert.equal(databaseRequests,3);
  tests++;
  await page.getByRole("button",{name:"Installation",exact:true}).click();
  tests++;
  for(const width of [320,768,1440]) {
    await page.setViewportSize({width,height:1000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`English overflow at ${width}`);
    await page.screenshot({path:path.join(output,`installation-en-${width}.png`),fullPage:true});
    tests++;
  }
  await page.getByRole("button",{name:"FR",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"Les modifications du serveur nécessitent"}).waitFor();
  await page.getByRole("heading",{name:"Installation",exact:true}).waitFor();
  for(const width of [320,768,1440]) {
    await page.setViewportSize({width,height:1000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`overflow at ${width}`);
    await page.screenshot({path:path.join(output,`installation-fr-${width}.png`),fullPage:true});
    tests++;
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole("button",{name:"Vue d’ensemble",exact:true}).click();
  await page.screenshot({path:path.join(output,"overview-fr-1440.png"),fullPage:true});
  await page.getByRole("button",{name:"Examiner l’opération",exact:true}).click();
  assert.equal(await page.getByRole("button",{name:"Exécuter l’opération examinée",exact:true}).isEnabled(),true);
  tests++;
  commissioned=true;
  await page.getByRole("button",{name:"Actualiser l’état",exact:true}).click();
  await page.getByText("L’agent local verrouille la configuration initiale",{exact:false}).waitFor();
  assert.equal(await page.locator("#deployment-json").count(),0);
  tests++;
  expired=true;
  await page.getByRole("button",{name:"Actualiser l’état",exact:true}).click();
  await page.getByRole("heading",{name:"Connexion administrateur",exact:true}).waitFor();
  assert.equal(await page.locator("body").innerText().then(text=>text.includes("synthetic-operation-001")),false);
  assert.deepEqual(errors,[]);
  tests++;
  console.log(JSON.stringify({suite:"synthetic API UI fixture",passed:tests,screenshots:output,productionInfrastructureVerified:false}));
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
