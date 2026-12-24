/**
 * The bed proxy: details of a stay, observation settings of a ward, discharge plan and counts of the ward register.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {policy,upstreamRoute} from "./proxy-policy";
describe("beds proxy: stay details (V820)",()=>{
 const id="0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f";
 it("reads and records through one stay route mapped upstream",()=>{
  expect(policy("GET","stay-details/"+id)).toBe(true);
  expect(policy("POST","stay-details/"+id)).toBe(true);
  expect(upstreamRoute("stay-details/"+id.toUpperCase())).toBe("/api/v1/clinical/adt/encounters/"+id+"/stay-details");
 });
 it("refuses a non-canonical id or extra segment",()=>{
  expect(policy("GET","stay-details/not-a-uuid")).toBe(false);
  expect(policy("GET","stay-details/"+id+"/x")).toBe(false);
 });
});
describe("beds proxy: ward observation settings (V821)",()=>{
 it("reads, proposes and decides by version",()=>{
  expect(policy("GET","ward-observation-settings")).toBe(true);
  expect(policy("POST","ward-observation-settings")).toBe(true);
  expect(policy("POST","ward-observation-settings/3/decision")).toBe(true);
  expect(policy("GET","ward-observation-settings/3/decision")).toBe(false);
  expect(policy("POST","ward-observation-settings/0/decision")).toBe(false);
  expect(upstreamRoute("ward-observation-settings/3/decision")).toBe("/api/v1/clinical/adt/ward-observation-settings/3/decision");
 });
});
describe("beds proxy: discharge plan (V822) and ward register counts",()=>{
 const id="0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f";
 it("maps both routes",()=>{
  expect(policy("GET","discharge-plan/"+id)).toBe(true);
  expect(policy("POST","discharge-plan/"+id)).toBe(true);
  expect(upstreamRoute("discharge-plan/"+id)).toBe("/api/v1/clinical/adt/encounters/"+id+"/discharge-plan");
  expect(policy("GET","ward-register-counts")).toBe(true);
  expect(policy("POST","ward-register-counts")).toBe(false);
  expect(upstreamRoute("ward-register-counts")).toBe("/api/v1/clinical/adt/ward-register-counts");
 });
});
