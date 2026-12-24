/**
 * The bed proxy: confirmed outcomes for a limited number of days, ward list settings and ward task rules.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {policy,upstreamRoute} from "./proxy-policy";
describe("beds proxy: confirmed outcomes",()=>{
 it("allows a bounded day window and maps upstream",()=>{
  expect(policy("GET","outcomes-confirmed/30")).toBe(true);
  expect(upstreamRoute("outcomes-confirmed/30")).toBe("/api/v1/clinical/adt/outcomes-confirmed/30");
 });
 it("refuses out-of-range windows and POST",()=>{
  expect(policy("GET","outcomes-confirmed/0")).toBe(false);
  expect(policy("GET","outcomes-confirmed/91")).toBe(false);
  expect(policy("POST","outcomes-confirmed/30")).toBe(false);
 });
});
it("ward list settings (V660, m04.wards.leftListDays) are read and changed through one fixed route",()=>{
  expect(policy("GET","ward-list-settings")).toBe(true);
  expect(policy("POST","ward-list-settings")).toBe(true);
  expect(upstreamRoute("ward-list-settings")).toBe("/api/v1/clinical/adt/ward-list-settings");
});
it("ward task rules (V661): list, propose, decision and retire map upstream; GET on an action is refused",()=>{
  const id="0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f";
  expect(policy("GET","ward-task-rules")).toBe(true);
  expect(policy("POST","ward-task-rules")).toBe(true);
  expect(policy("POST","ward-task-rules/"+id+"/decision")).toBe(true);
  expect(policy("GET","ward-task-rules/"+id+"/retire")).toBe(false);
  expect(upstreamRoute("ward-task-rules/"+id+"/retire")).toBe("/api/v1/clinical/adt/ward-task-rules/"+id+"/retire");
});
