/**
 * The bed proxy: the fluid balance of one stay is read and recorded through one address; a malformed number or a longer address is
 * refused.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {policy,upstreamRoute} from "./proxy-policy";
describe("beds proxy: ward fluid balance (V700)",()=>{
 const id="0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f";
 it("reads and records through one stay route mapped upstream",()=>{
  expect(policy("GET","fluid-balance/"+id)).toBe(true);
  expect(policy("POST","fluid-balance/"+id)).toBe(true);
  expect(upstreamRoute("fluid-balance/"+id.toUpperCase())).toBe("/api/v1/clinical/adt/encounters/"+id+"/fluid-balance");
 });
 it("refuses a non-canonical id or extra segment",()=>{
  expect(policy("GET","fluid-balance/not-a-uuid")).toBe(false);
  expect(policy("GET","fluid-balance")).toBe(false);
 });
});
