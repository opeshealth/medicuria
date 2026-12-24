/**
 * Announced emergency arrivals: only the documented addresses and known fields pass.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {parsePreAlertCommand,preAlertUpstream} from "./emergency-pre-alerts.mjs";
const id="0b8f2c1e-4a6d-4c1b-9e2f-3a4b5c6d7e8f";
describe("emergency pre-alerts BFF (V843)",()=>{
 it("routes only the documented paths",()=>{
  expect(preAlertUpstream("GET",["pre-alerts"],"")).toEqual({path:"/api/v1/triage/emergency/pre-alerts",write:false});
  expect(preAlertUpstream("POST",["pre-alerts"],"")?.action).toBe("record");
  expect(preAlertUpstream("POST",["pre-alerts",id,"close"],"")?.path).toBe("/api/v1/triage/emergency/pre-alerts/"+id+"/close");
  expect(preAlertUpstream("GET",["pre-alerts",id,"close"],"")).toBeNull();
  expect(preAlertUpstream("POST",["pre-alerts",id.toUpperCase(),"close"],"")).toBeNull();
  expect(preAlertUpstream("GET",["pre-alerts"],"x=1")).toBeNull();
 });
 it("allowlists the record and close bodies",()=>{
  expect(parsePreAlertCommand("record",{commandId:id,what:" Road accident, two adults ",from:"Bonaberi",etaMinutes:15})).toEqual({commandId:id,what:"Road accident, two adults",from:"Bonaberi",etaMinutes:15});
  expect(parsePreAlertCommand("record",{commandId:id,what:"x",from:"y",etaMinutes:1441})).toBeNull();
  expect(parsePreAlertCommand("record",{commandId:id,what:"",from:"y",etaMinutes:1})).toBeNull();
  expect(parsePreAlertCommand("record",{commandId:id,what:"x",from:"y",etaMinutes:1,patientId:id})).toBeNull();
  expect(parsePreAlertCommand("close",{commandId:id,outcome:"ARRIVED"})).toEqual({commandId:id,outcome:"ARRIVED"});
  expect(parsePreAlertCommand("close",{commandId:id,outcome:"DONE"})).toBeNull();
 });
});
