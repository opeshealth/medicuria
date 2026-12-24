/**
 * Editing the installation configuration field by field: the other values stay as they were, and unsafe field names are refused.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {configuredNodes, roleCounts, updateValue, valueAt} from "../src/configuration.ts";

test("structured fields update one authoritative configuration while preserving sibling values", () => {
  const original={metadata:{name:"hospital"},spec:{hospital:{name:"Hôpital synthétique",country:"CM"},network:{hostname:"hospital.example"}}};
  const updated=updateValue(original,["spec","hospital","country"],"SN");
  assert.equal(valueAt(updated,["spec","hospital","country"]),"SN");
  assert.equal(original.spec.hospital.country,"CM");
  assert.equal(valueAt(updated,["spec","hospital","name"]),"Hôpital synthétique");
  assert.equal(valueAt(updated,["spec","network","hostname"]),"hospital.example");
});

test("node role edits preserve entered names and addresses and do not count duplicate or unknown roles", () => {
  const original={spec:{nodes:[{name:"primary",address:"192.0.2.10",roles:["application"]},{name:"secondary",address:"192.0.2.11",roles:["database"]}]}};
  const updated=updateValue(original,["spec","nodes",0,"roles"],["application","database","database","unapproved-role"]);
  assert.equal(configuredNodes(updated)[0].name,"primary");
  assert.equal(configuredNodes(updated)[0].address,"192.0.2.10");
  assert.equal(configuredNodes(updated)[1].name,"secondary");
  assert.equal(roleCounts(updated).database,2);
  assert.equal(roleCounts(updated).application,1);
  assert.equal(roleCounts(updated)["unapproved-role"],undefined);
  assert.deepEqual(original.spec.nodes[0].roles,["application"]);
});

test("configuration updates reject prototype manipulation paths", () => {
  for(const path of [["__proto__","polluted"],["spec","constructor","prototype"],["spec","prototype"]]) {
    assert.throws(()=>updateValue({},path,true));
  }
  assert.equal({}.polluted,undefined);
});
