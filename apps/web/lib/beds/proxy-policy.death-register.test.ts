/**
 * The bed proxy: the deaths register is read by year and the civil registration of one death can be recorded.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {policy,upstreamRoute} from "./proxy-policy";
describe("beds proxy: deaths register (V518 GET)",()=>{
 it("reads and still records death confirmations on the same path",()=>{
  expect(policy("GET","death-confirmations")).toBe(true);
  expect(policy("POST","death-confirmations")).toBe(true);
  expect(upstreamRoute("death-confirmations")).toBe("/api/v1/clinical/death-confirmations");
 });
 it("reads one year and records the civil registration of one death",()=>{
  const id="5d2f4d1e-7a53-4c0e-9c1f-0a1b2c3d4e5f";
  expect(policy("GET","death-confirmations/2026")).toBe(true);
  expect(policy("POST","death-confirmations/2026")).toBe(false);
  expect(policy("GET","death-confirmations/26")).toBe(false);
  expect(upstreamRoute("death-confirmations/2026")).toBe("/api/v1/clinical/death-confirmations?year=2026");
  expect(policy("POST","death-civil-registration/"+id)).toBe(true);
  expect(policy("GET","death-civil-registration/"+id)).toBe(false);
  expect(upstreamRoute("death-civil-registration/"+id)).toBe("/api/v1/clinical/death-confirmations/"+id+"/civil-registration");
 });
});
