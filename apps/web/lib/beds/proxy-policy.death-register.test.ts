import {describe,expect,it} from "vitest";
import {policy,upstreamRoute} from "./proxy-policy";
describe("beds proxy: deaths register (V518 GET)",()=>{
 it("reads and still records death confirmations on the same path",()=>{
  expect(policy("GET","death-confirmations")).toBe(true);
  expect(policy("POST","death-confirmations")).toBe(true);
  expect(upstreamRoute("death-confirmations")).toBe("/api/v1/clinical/death-confirmations");
 });
});
