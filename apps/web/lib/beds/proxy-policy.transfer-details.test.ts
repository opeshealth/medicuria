/**
 * The bed proxy: details of a transfer are read and recorded through one address, and nothing else under it.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {policy,upstreamRoute} from "./proxy-policy";
describe("beds proxy: transfer details (V801)",()=>{
 const id="0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f";
 it("reads and records through one route mapped upstream",()=>{
  expect(policy("GET","transfer-details/"+id)).toBe(true);
  expect(policy("POST","transfer-details/"+id)).toBe(true);
  expect(upstreamRoute("transfer-details/"+id.toUpperCase())).toBe("/api/v1/clinical/adt/encounters/"+id+"/transfer-details");
 });
 it("refuses anything else",()=>{
  expect(policy("GET","transfer-details/not-a-uuid")).toBe(false);
  expect(policy("POST","transfer-details/"+id+"/x")).toBe(false);
 });
});
