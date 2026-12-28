/**
 * Weeks, worked hours and licences on the HR pages: a night shift counts once, an open one adds no hours, and pay is hidden until asked
 * for.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {buildPath,call,hasActiveLicence,HIDDEN_AMOUNT,shiftHours,showMoney,shownAmount,uniqueShifts,weekDates} from "./client.ts";

test("the week runs Monday to Sunday around the given day",()=>{
 assert.deepEqual(weekDates("2026-12-13"),["2026-12-07","2026-12-08","2026-12-09","2026-12-10","2026-12-11","2026-12-12","2026-12-13"]);
 assert.equal(weekDates("2026-12-07")[0],"2026-12-07");
});
test("moving by weeks crosses months and years",()=>{
 assert.deepEqual(weekDates("2026-12-31",1).slice(0,2),["2027-01-04","2027-01-05"]);
 assert.equal(weekDates("2026-03-02",-1)[0],"2026-02-23");
});
test("an invalid day gives no week",()=>{
 assert.deepEqual(weekDates("2026-02-30"),[]);
 assert.deepEqual(weekDates("13/12/2026"),[]);
 assert.deepEqual(weekDates("2026-12-13",1.5),[]);
});
test("pay amounts stay hidden until shown",()=>{
 assert.equal(shownAmount("450000.00","en",false),HIDDEN_AMOUNT);
 assert.equal(shownAmount("450000.00","en",true),showMoney("450000.00","en"));
 assert.match(shownAmount("450000.00","fr",true),/^450\s000$/u);
});
test("a night shift returned for two days counts once",()=>{
 const night={startsAt:"2026-12-10T19:00:00Z",endsAt:"2026-12-11T07:00:00Z"};
 const day={startsAt:"2026-12-09T07:00:00Z",endsAt:"2026-12-09T15:00:00Z"};
 const shifts=uniqueShifts([{shifts:[day]},{shifts:[night]},{shifts:[{...night}]}]);
 assert.equal(shifts.length,2);
 assert.equal(shiftHours(shifts),20);
});
test("open or broken shifts add no hours",()=>{
 assert.equal(shiftHours([{startsAt:"2026-12-09T07:00:00Z",endsAt:null},{startsAt:"bad",endsAt:"2026-12-09T08:00:00Z"}]),0);
 assert.equal(shiftHours([{startsAt:"2026-12-09T07:00:00Z",endsAt:"2026-12-09T07:40:00Z"}]),0.5);
});
test("only a verified, unexpired licence counts as active",()=>{
 const base={kind:"LICENCE",status:"VERIFIED",expiresOn:"2027-12-31",documentRef:"doc-1"};
 assert.equal(hasActiveLicence([base],"2026-12-13"),true);
 assert.equal(hasActiveLicence([{...base,expiresOn:null}],"2026-12-13"),true);
 assert.equal(hasActiveLicence([{...base,expiresOn:"2026-12-12"}],"2026-12-13"),false);
 assert.equal(hasActiveLicence([{...base,status:"PENDING"}],"2026-12-13"),false);
 assert.equal(hasActiveLicence([{...base,kind:"CERTIFICATE"}],"2026-12-13"),false);
 assert.equal(hasActiveLicence([{...base,documentRef:null}],"2026-12-13"),false,"the original must be on file");
 assert.equal(hasActiveLicence([],"2026-12-13"),false);
});
test("profile reads go through the HR proxy",()=>{
 assert.equal(buildPath("me/workday",{date:"2026-12-13"}),"/api/hr/proxy/me/workday?date=2026-12-13");
 assert.equal(buildPath("me/leave"),"/api/hr/proxy/me/leave");
});
/** Answers each request in turn and counts them. */
async function asked(answers,run){
 const real=globalThis.fetch;let n=0;
 globalThis.fetch=async()=>{const [status,body]=answers[Math.min(n++,answers.length-1)];return new Response(JSON.stringify(body),{status});};
 try{return {result:await run(),times:n};}finally{globalThis.fetch=real;}
}
test("a read whose first answer came too late is asked once more by itself",async()=>{
 const late=[503,{error:"hr_unavailable"}];
 const {result,times}=await asked([late,[200,{linked:true}]],()=>call("GET","me/leave"));
 assert.equal(result.ok,true);assert.equal(times,2);
 const down=await asked([late],()=>call("GET","me/leave"));
 assert.equal(down.result.ok,false);assert.equal(down.times,2,"twice, never endlessly");
});
test("a save, a refusal and a service that is not set up are never repeated",async()=>{
 assert.equal((await asked([[503,{error:"hr_unavailable"}]],()=>call("POST","me/leave-requests",{key:"k",body:{}}))).times,1);
 assert.equal((await asked([[403,{error:"permission_denied"}]],()=>call("GET","staff/1"))).times,1);
 assert.equal((await asked([[503,{error:"hr_not_configured"}]],()=>call("GET","staff/1"))).times,1);
});
test("a page that was left asks nothing again",async()=>{
 const left=new AbortController();left.abort();
 const {result,times}=await asked([[503,{error:"hr_unavailable"}]],()=>call("GET","me/leave",{signal:left.signal}));
 assert.equal(times,1);assert.equal(result.ok,false);
});
