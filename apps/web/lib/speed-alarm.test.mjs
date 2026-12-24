/**
 * The alarm for slow answers: how the times are counted, when it warns, and that no patient number is kept in an address.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {createSpeedAlarm,percentile,routeTemplate} from "./speed-alarm.mjs";
const MIN=60_000;// one minute of fake clock

describe("speed alarm (M40)",()=>{
 it("keeps route templates free of identifiers and query strings",()=>{
  expect(routeTemplate("get","https://c:8443/api/v1/patients/0b8f2c1e-4a6d-4c1b-9e2f-3a4b5c6d7e8f/vitals?name=Jean")).toBe("GET /api/v1/patients/:id/vitals");
  expect(routeTemplate("POST","/api/v1/registry/CM-OHN-123456/link")).toBe("POST /api/v1/registry/:id/link");
  expect(routeTemplate("GET","/api/v1/search/jean.dupont@x.cm")).toBe("GET /api/v1/search/:id");
  expect(routeTemplate("GET","/api/v1/search/Mbarga")).toBe("GET /api/v1/search/:id");
  expect(routeTemplate("POST","/api/v1/operations/M37/items")).toBe("POST /api/v1/operations/M37/items");
 });
 it("computes nearest-rank percentiles",()=>{
  const s=Array.from({length:100},(_,i)=>i+1);
  expect([percentile(s,50),percentile(s,95),percentile(s,99)]).toEqual([50,95,99]);
  expect(percentile([],95)).toBeNull();
 });
 it("reports 5 and 60 minute windows and drops old samples",()=>{
  let t=600*MIN;const a=createSpeedAlarm({now:()=>t});
  a.record("GET /api/v1/a",100);t+=10*MIN;a.record("GET /api/v1/a",300);
  expect(a.window(5).overall.count).toBe(1);expect(a.window(60).overall.count).toBe(2);
  t+=61*MIN;a.record("GET /api/v1/b",5);
  expect(a.window(60).overall.count).toBe(1);
 });
 it("alerts once when p95 passes the threshold, then waits the repeat time",async()=>{
  let t=1e12;const sent=[];const a=createSpeedAlarm({now:()=>t,notify:async(x)=>{sent.push(x);return true;},log:()=>{}});
  a.applySettings([{key:"speed_alarm_p95_ms",value:500},{key:"speed_alarm_repeat_minutes",value:10}]);
  for(let i=0;i<30;i++)a.record("GET /api/v1/lab/queue",900);
  expect(await a.check()).toBe(true);expect(await a.check()).toBe(false);
  expect(sent.length).toBe(1);expect(sent[0].title).toContain("GET /api/v1/lab/queue");
  t+=11*MIN;for(let i=0;i<30;i++)a.record("GET /api/v1/lab/queue",900);
  expect(await a.check()).toBe(true);expect(sent.length).toBe(2);
  expect(a.report().alarm).toBe(true);
 });
 it("stays quiet under the threshold or with too few samples",async()=>{
  const sent=[];const a=createSpeedAlarm({notify:async(x)=>{sent.push(x);return true;},log:()=>{}});
  for(let i=0;i<5;i++)a.record("GET /api/v1/x",5000);
  for(let i=0;i<200;i++)a.record("GET /api/v1/y",200);
  expect(await a.check()).toBe(false);expect(sent.length).toBe(0);
 });
});
