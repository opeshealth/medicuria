/** After an incident: whose casualty list is shown. And who is a doctor on the emergency page, by the profile of the job. */
import {describe,expect,it} from "vitest";
import {shownIncident,type Change} from "./ed-m29";
import {roleOf} from "./ed-config";

const change=(level:Change["level"],incidentId?:number)=>({level,incidentId,reason:"x",recordedAt:"2026-12-24T08:00:00Z",version:1,canDeclare:false}) as Change;
describe("the casualty list after the stand-down",()=>{
 it("shows the active incident while one is declared",()=>{expect(shownIncident("ALERT",[change("ALERT",7)])).toBeNull();});
 it("shows the last incident once it is over, newest first",()=>{expect(shownIncident("NORMAL",[change("NORMAL"),change("MASS_CASUALTY",7),change("ALERT",3)])).toBe(7);});
 it("shows nothing when no incident is known",()=>{expect(shownIncident("NORMAL",[])).toBeNull();expect(shownIncident("NORMAL",[change("ALERT")])).toBeNull();});
});
describe("the emergency page of each job",()=>{
 it("gives every doctor the doctor's page and the medical director the director's",()=>{
  for(const p of ["R01","R02","R03","R04","R20"])expect(roleOf(p)).toBe("doctor");
  expect(roleOf("R40")).toBe("director");expect(roleOf("R06")).toBe("nurse");expect(roleOf("R07")).toBe("charge");
 });
});
