/**
 * The maternity proxy: caesarean call, checks after birth, newborn care, birth alert limit and corrections, each with its method.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {policy,scopedQuery,upstreamRoute} from "./proxy-policy";
describe("maternity proxy: caesarean call, check after birth, newborn care (V900)",()=>{
 const id="0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f";
 it("allows the caesarean call as a command only",()=>{
  expect(policy("POST",["labours",id,"caesarean"])).toBe(true);
  expect(policy("GET",["labours",id,"caesarean"])).toBe(false);
  expect(upstreamRoute(["labours",id,"caesarean"])).toBe("/api/v1/clinical/maternity/labours/"+id+"/caesarean");
 });
 it("reads and records checks after birth and newborn care on a birth",()=>{
  for(const k of ["checks","care"]){
   expect(policy("GET",["births",id,k])).toBe(true);
   expect(policy("POST",["births",id,k])).toBe(true);
  }
 });
 it("refuses the wrong parent or a bad id",()=>{
  expect(policy("POST",["labours",id,"care"])).toBe(false);
  expect(policy("POST",["births","not-a-uuid","checks"])).toBe(false);
 });
 it("reads and changes the birth alert limit (V901)",()=>{
  expect(policy("GET",["birth-alert-settings"])).toBe(true);
  expect(policy("POST",["birth-alert-settings"])).toBe(true);
 });
 it("confirms the issued newborn record number and reads the newborn setting (V902)",()=>{
  const nb="0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f";
  expect(policy("POST",["newborns",nb,"confirmation"])).toBe(true);
  expect(policy("GET",["newborns",nb,"confirmation"])).toBe(false);
  expect(policy("GET",["newborn-settings"])).toBe(true);
 });
 it("closes a labour, withdraws a call, corrects a birth and filters by period (V1242)",()=>{
  for(const [a,b] of [["labours","closure"],["labours","caesarean-withdrawal"],["births","correction"],["pregnancies","checks"]])expect(policy("POST",[a,id,b])).toBe(true);
  expect(policy("GET",["labours",id,"closure"])).toBe(false);
  expect(policy("POST",["pressure-settings"])).toBe(true);
  expect(scopedQuery("GET",["births"],new URLSearchParams("from=2026-12-01&to=2026-12-31"))?.toString()).toBe("from=2026-12-01&to=2026-12-31");
  expect(scopedQuery("GET",["births"],new URLSearchParams("from=x"))).toBeNull();
  expect(scopedQuery("GET",["labours"],new URLSearchParams("from=2026-12-01"))).toBeNull();
 });
});
