/**
 * Rules of the installation wizard: words in both languages, no passwords in a configuration or a handover file, and unknown figures
 * shown as unknown.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {containsInlineSecret, exampleDeployment, findConfigurationMatches, isActiveOperationState, navigation, operationLogsPayload, parseConfiguration, sectionFacts, sectionPayload, summarizeValidationResult, visiblePayload, wizardSteps} from "../src/model.ts";
import {dictionaries} from "../src/i18n.ts";

test("every navigation destination and all 20 wizard stages have EN/FR labels", () => {
  assert.equal(navigation.length, 22);
  assert.equal(wizardSteps.length, 20);
  assert.equal(new Set(navigation).size, navigation.length);
  assert.equal(new Set(wizardSteps).size, wizardSteps.length);
  assert.deepEqual(Object.keys(dictionaries.en).sort(), Object.keys(dictionaries.fr).sort());
  for (const key of [...navigation, ...wizardSteps]) {
    assert.ok(dictionaries.en[key]);
    assert.ok(dictionaries.fr[key]);
  }
});

test("configuration parser rejects scalar, null and array payloads", () => {
  for (const source of ["null", "[]", "1", '"string"', "false"]) assert.throws(() => parseConfiguration(source));
  assert.deepEqual(parseConfiguration('{"kind":"HospitalDeployment"}'), {kind:"HospitalDeployment"});
});

test("credentials nested in configurations are denied while secret references remain permitted", () => {
  assert.equal(containsInlineSecret(exampleDeployment), false);
  assert.equal(containsInlineSecret({spec:{security:{secretProvider:"hospital-vault",secretRef:"database/runtime"}}}), false);
  for (const key of ["password", "token", "clientSecret", "privateKey", "accessToken", "refreshToken"]) {
    assert.equal(containsInlineSecret({spec:{nodes:[{[key]: "sensitive"}]}}), true);
  }
});

test("handover redaction removes nested credential fields without changing reported health", () => {
  const result = visiblePayload({csrfToken:"csrf", password:"secret", list:[{credential:"private",status:"FAILED"}], identity:{clientSecret:"private",available:false}});
  assert.deepEqual(result, {list:[{status:"FAILED"}],identity:{available:false}});
});

test("missing infrastructure metrics remain unknown and distinct from measured zero", () => {
  assert.equal(sectionPayload("replication", {}, {}, {}), null);
  assert.deepEqual(sectionPayload("replication", {replication:{lagBytes:0}}, null, null), {replication:{lagBytes:0}});
  assert.deepEqual(sectionPayload("services", null, {services:[]}, null), {services:[]});
});

test("dashboard does not substitute unrelated data for a missing source", () => {
  assert.equal(sectionPayload("backups", {version:"0.1.0"}, {services:["clinical-core"]}, {cpu:{cores:8}}), null);
});

test("source inventory fields wire to service, database and node management views", () => {
  const inventory = {deployableServices:[{name:"clinical-core",database:{schemas:[{name:"clinical"}]},networkPorts:[{port:8480}],sourceDependencies:[{type:"oidc"}]}]};
  assert.deepEqual(sectionPayload("services", null, inventory, null), inventory);
  assert.deepEqual(sectionPayload("database", null, inventory, null), {databaseInventory:[{name:"clinical-core",database:{schemas:[{name:"clinical"}]},migrations:undefined}]});
  assert.deepEqual(sectionPayload("nodes", null, null, {logicalCPUs:8,MemAvailableBytes:0}), {logicalCPUs:8,MemAvailableBytes:0});
});

test("progress bar animation activates only for RUNNING and VALIDATING operation states", () => {
  assert.equal(isActiveOperationState("RUNNING"), true);
  assert.equal(isActiveOperationState("VALIDATING"), true);
  assert.equal(isActiveOperationState("running"), true);
  assert.equal(isActiveOperationState("validating"), true);
  for (const state of ["PLANNED", "PAUSED", "COMPLETED", "FAILED", "CANCELLED"]) {
    assert.equal(isActiveOperationState(state), false);
  }
});

test("operation logs export includes steps and logs while redacting sensitive credentials", () => {
  const exported = operationLogsPayload({
    id: "op-2026-01",
    kind: "install",
    state: "RUNNING",
    steps: [{id: "preflight", action: "check", state: "COMPLETED"}],
    logs: [{level: "info", message: "started", password: "leaked", token: "secret-token"}],
    clientSecret: "never-export"
  }, "2026-12-08T00:00:00.000Z");
  assert.deepEqual(exported, {
    exportedAt: "2026-12-08T00:00:00.000Z",
    operationId: "op-2026-01",
    kind: "install",
    state: "RUNNING",
    createdAt: null,
    completedAt: null,
    fingerprint: null,
    error: null,
    steps: [{id: "preflight", action: "check", state: "COMPLETED"}],
    logs: [{level: "info", message: "started"}],
    operation: {
      id: "op-2026-01",
      kind: "install",
      state: "RUNNING",
      steps: [{id: "preflight", action: "check", state: "COMPLETED"}],
      logs: [{level: "info", message: "started"}]
    }
  });
});

test("validation result summarizer classifies pass, warning, and failure outcomes with messages", () => {
  assert.equal(summarizeValidationResult(null), null);
  assert.deepEqual(
    summarizeValidationResult({checks: [{id: "db", state: "PASSED"}, {id: "tls", state: "OK"}]}),
    {outcome: "pass", total: 2, passed: 2, warnings: 0, failed: 0, messages: []}
  );
  assert.deepEqual(
    summarizeValidationResult({checks: [{id: "db", state: "PASSED"}, {id: "dns", state: "WARNING", message: "External DNS skipped"}]}),
    {outcome: "warn", total: 2, passed: 1, warnings: 1, failed: 0, messages: ["dns: External DNS skipped"]}
  );
  assert.deepEqual(
    summarizeValidationResult({checks: [{id: "fixture", state: "BLOCKED", message: "No real infrastructure attached"}]}),
    {outcome: "fail", total: 1, passed: 0, warnings: 0, failed: 1, messages: ["fixture: No real infrastructure attached"]}
  );
});

test("configuration keyword search locates case-insensitive matches with exact line numbers and previews", () => {
  const sample = JSON.stringify(exampleDeployment, null, 2);
  assert.deepEqual(findConfigurationMatches(sample, "   "), []);
  const matches = findConfigurationMatches(sample, "TLS");
  assert.equal(matches.length, 2);
  assert.ok(matches.every(m => m.line > 0 && m.preview.toLowerCase().includes("tls")));
  assert.equal(sample.slice(matches[0].index, matches[0].index + matches[0].length).toLowerCase(), "tls");
});

test("W10-08: every dashboard section after the overview has spec headline facts, never guessed", () => {
  for (const section of navigation.filter(item => item !== "overview" && item !== "installation")) {
    const facts = sectionFacts(section, null, null, null);
    assert.ok(facts.length > 0, section);
    for (const fact of facts) {
      assert.ok(dictionaries.en[fact.key] && dictionaries.fr[fact.key], fact.key);
      if (!["factOperations", "factOperationsFailed"].includes(fact.key)) assert.equal(fact.value, null, section + " " + fact.key + " must say not reported");
    }
  }
  const inventory = {deployableServices: [{name: "a", database: {}, migrations: ["V1", "V2"], networkPorts: [8080], sourceDependencies: [{type: "oidc"}]}, {name: "b", networkPorts: []}],
    missingDeploymentComponents: [{id: "x"}], productionReleaseGates: {gates: [{status: "PASS"}, {status: "OPEN"}]}};
  const by = section => Object.fromEntries(sectionFacts(section, null, inventory, null).map(f => [f.key, f]));
  assert.equal(by("database").factMigrations.value, 2);
  assert.equal(by("database").factDatabases.value, 1);
  assert.equal(by("network").factServicesWithPorts.value, 1);
  assert.equal(by("identity").factOidcServices.value, 1);
  assert.equal(by("security").factGatesOpen.value, 1);
  assert.equal(by("security").factGatesOpen.tone, "warning");
  assert.equal(by("infrastructure").factMissing.value, 1);
  const audit = Object.fromEntries(sectionFacts("audit", {operations: [{id: "1", state: "FAILED"}, {id: "2", state: "COMPLETED"}]}, null, null).map(f => [f.key, f]));
  assert.equal(audit.factOperationsFailed.value, 1);
  assert.equal(audit.factOperationsFailed.tone, "danger");
  const nodes = Object.fromEntries(sectionFacts("nodes", null, null, {logicalCPUs: 8, MemTotalBytes: 17179869184}).map(f => [f.key, f]));
  assert.equal(nodes.factCpus.value, 8);
  assert.equal(nodes.factMemoryTotal.value, "16.0 GiB");
});
