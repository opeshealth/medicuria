/**
 * Calls to patients: only the documented addresses and known fields pass.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {parsePatientCall,patientCallUpstream} from "./patient-calls.mjs";
const id="0b8f2c1e-4a6d-4c1b-9e2f-3a4b5c6d7e8f",p="1c9f2c1e-4a6d-4c1b-9e2f-3a4b5c6d7e8f";
describe("calls to patients BFF (V800)",()=>{
 it("routes only the documented paths",()=>{
  expect(patientCallUpstream("POST",[],"")).toEqual({path:"/api/v1/triage/patient-calls",write:true});
  expect(patientCallUpstream("GET",["patients",p],"")).toEqual({path:"/api/v1/triage/patient-calls/patients/"+p,write:false});
  expect(patientCallUpstream("GET",[],"")).toBeNull();
  expect(patientCallUpstream("POST",["patients",p],"")).toBeNull();
  expect(patientCallUpstream("GET",["patients",p.toUpperCase()],"")).toBeNull();
  expect(patientCallUpstream("GET",["patients",p],"x=1")).toBeNull();
 });
 it("allowlists the call body",()=>{
  expect(parsePatientCall({commandId:id,patientId:p,outcome:"REACHED",message:" Come back tomorrow ",regarding:"Full blood count",numberDialled:"12345"}))
   .toEqual({commandId:id,patientId:p,outcome:"REACHED",message:"Come back tomorrow",regarding:"Full blood count",numberDialled:"12345"});
  expect(parsePatientCall({commandId:id,patientId:p,outcome:"NO_ANSWER"})).toEqual({commandId:id,patientId:p,outcome:"NO_ANSWER"});
  expect(parsePatientCall({commandId:id,patientId:p,outcome:"REACHED"})).toBeNull();
  expect(parsePatientCall({commandId:id,patientId:p,outcome:"MAYBE"})).toBeNull();
  expect(parsePatientCall({commandId:id,patientId:p,outcome:"NO_ANSWER",numberDialled:"call me"})).toBeNull();
  expect(parsePatientCall({commandId:id,patientId:p,outcome:"NO_ANSWER",extra:1})).toBeNull();
  expect(parsePatientCall({commandId:id,patientId:p,outcome:"NO_ANSWER",message:"a\u0001b"})).toBeNull();
 });
});
