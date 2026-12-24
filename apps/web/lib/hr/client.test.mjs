/**
 * Weeks, worked hours and licences on the HR pages: a night shift counts once, an open one adds no hours, and pay is hidden until asked
 * for.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {buildPath,hasActiveLicence,HIDDEN_AMOUNT,shiftHours,showMoney,shownAmount,uniqueShifts,weekDates} from "./client.ts";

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
