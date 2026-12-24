/**
 * The bed proxy: fluid totals of the facility can only be read, for well-formed dates.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {policy,upstreamRoute} from "./proxy-policy";
describe("beds proxy: facility fluid totals (nurse Reports)",()=>{
 const from=Date.parse("2026-12-18T23:00:00Z"),to=Date.parse("2026-12-19T23:00:00Z");
 it("reads only, mapped upstream with ISO bounds",()=>{
  expect(policy("GET","fluid-totals/"+from+"/"+to)).toBe(true);
  expect(policy("POST","fluid-totals/"+from+"/"+to)).toBe(false);
  expect(upstreamRoute("fluid-totals/"+from+"/"+to)).toBe("/api/v1/clinical/adt/fluid-balance/totals?from=2026-12-18T23:00:00.000Z&to=2026-12-19T23:00:00.000Z");
 });
 it("refuses malformed bounds",()=>{
  expect(policy("GET","fluid-totals/abc/123")).toBe(false);
  expect(policy("GET","fluid-totals/"+from)).toBe(false);
 });
});
