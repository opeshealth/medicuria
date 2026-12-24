/**
 * The API contract of the deployment manager lists exactly the routes of its Go server, with their protection.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
import {fileURLToPath} from "node:url";

const contractURL = new URL("../api/openapi.json", import.meta.url);
const contract = JSON.parse(readFileSync(contractURL,"utf8"));
const server = readFileSync(new URL("../../../tools/deployment-manager/internal/sedm/server.go",import.meta.url),"utf8");

test("OpenAPI describes every current Go administrative route exactly once", () => {
  assert.equal(contract.openapi,"3.1.0");
  const paths = [...new Set([...server.matchAll(/"(\/api\/[^"\s]+)"/g)].map(match=>match[1]))].sort();
  assert.deepEqual(Object.keys(contract.paths).sort(), paths);
  assert.equal(paths.length,12);
  const operationIds = Object.values(contract.paths).flatMap(item=>Object.values(item).map(operation=>operation.operationId));
  assert.equal(new Set(operationIds).size,13);
});

test("mutations require current-session CSRF and session exchange alone is public", () => {
  for (const [path,item] of Object.entries(contract.paths)) {
    if(path==="/api/session") assert.deepEqual(item.post.security,[]);
    else for (const method of ["post","put"]) if(item[method]) assert.ok(item[method].parameters.some(parameter=>parameter.$ref==="#/components/parameters/CSRF"),path);
  }
  assert.deepEqual(contract.security,[{AdministrativeSession:[]}]);
  assert.equal(contract.components.securitySchemes.AdministrativeSession.name,"sedm_session");
});

test("draft save exposes optimistic concurrency and never authorizes execution", () => {
  const save=contract.paths["/api/draft"].put;
  assert.ok(save.responses["409"]);
  assert.deepEqual(save.requestBody.content["application/json"].schema.required,["version","configuration"]);
  assert.equal(save.requestBody.content["application/json"].schema.additionalProperties,false);
});

test("execution and cancellation are accepted requests and preserve independent clinical denial", () => {
  assert.ok(contract.paths["/api/execute"].post.responses["202"]);
  assert.ok(contract.paths["/api/cancel"].post.responses["202"]);
  assert.equal(contract.paths["/api/cancel"].post.responses["202"].content["application/json"].schema.properties.status.const,"cancellation requested");
  assert.equal(contract.components.schemas.Acceptance.properties.productionAuthorized.const,false);
  assert.equal(contract.components.schemas.Acceptance.properties.clinicalRelease.const,"DENIED");
});

test("contract references the existing local configuration schema without duplicating it", () => {
  const reference = contract.components.requestBodies.Deployment.content["application/json"].schema.$ref;
  assert.ok(existsSync(fileURLToPath(new URL(reference,contractURL))));
  assert.equal(contract.components.schemas.Operation.properties.config.$ref,reference);
});

test("cluster observation requires a saved scope and exposes unavailable authority", () => {
  const observe=contract.paths["/api/cluster"].get;
  assert.deepEqual(observe.parameters.map(parameter=>parameter.name),["operationId"]);
  assert.ok(observe.responses["503"]);
  assert.equal(observe.responses["200"].content["application/json"].schema.properties.productionAuthorized.const,false);
  assert.equal(observe.responses["200"].content["application/json"].schema.properties.capacityQualified.const,false);
});

test("database observations accept only a fixed view and no caller-supplied service or SQL", () => {
  const observe=contract.paths["/api/database"].get;
  assert.deepEqual(observe.parameters.map(parameter=>parameter.name),["view"]);
  assert.deepEqual(observe.parameters[0].schema.enum,["status","verify","replication"]);
  assert.ok(observe.responses["503"]);
  assert.equal(observe.responses["200"].content["application/json"].schema.properties.productionAuthorized.const,false);
});
