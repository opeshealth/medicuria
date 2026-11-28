import {test} from "node:test";
import assert from "node:assert/strict";
import {containsInlineSecret, exampleDeployment, navigation, parseConfiguration, sectionPayload, visiblePayload, wizardSteps} from "../src/model.ts";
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
