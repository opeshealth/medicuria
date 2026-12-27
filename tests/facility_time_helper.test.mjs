import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {facilityClockIn,facilityDay,showDateTime,showLongDate,yearsOld} from "../apps/web/lib/facility-format.ts";

// The server sends instants in UTC. What a screen shows is the hospital's clock: its time zone (M02) and its date and time format (M29).
// The zones here are test data: the hospital sets its own.
const WEST_AFRICA="Africa/Douala",TOKYO="Asia/Tokyo",TORONTO="America/Toronto";
const NIGHT="2026-12-11T23:30:00Z"; // 00:30 on 12 December at UTC+1
const H24={dateFormat:"DD/MM/YYYY",timeFormat:"24H"},H12={dateFormat:"DD/MM/YYYY",timeFormat:"12H"};
/** The zone is written after the time only when the clock of this machine shows another time. */
const named=(zone,minutesEast)=>new Date(NIGHT).getTimezoneOffset()===-minutesEast?"":" "+zone;

test("a time alone is shown on the hospital's clock, in the hospital's 12 or 24 hour format",()=>{
 assert.equal(showDateTime(NIGHT,H24,{part:"time"},WEST_AFRICA),"00:30"+named(WEST_AFRICA,60));
 assert.equal(showDateTime(NIGHT,H12,{part:"time"},WEST_AFRICA),"12:30 AM"+named(WEST_AFRICA,60));
 assert.equal(showDateTime(NIGHT,H24,{part:"time",seconds:true},WEST_AFRICA),"00:30:00"+named(WEST_AFRICA,60));
 assert.equal(showDateTime("2026-12-11T13:05:00Z",H12,{part:"time"},WEST_AFRICA),"2:05 PM"+named(WEST_AFRICA,60));
 assert.equal(showDateTime(NIGHT,H24,{part:"time",utc:true},WEST_AFRICA),"23:30 UTC");
});

test("another hospital's zone gives another time for the same instant",()=>{
 assert.equal(showDateTime(NIGHT,H24,{part:"time"},TOKYO),"08:30"+named(TOKYO,540));
 assert.equal(showDateTime(NIGHT,H24,{part:"time"},TORONTO),"18:30"+named(TORONTO,-300));
 assert.equal(showDateTime(NIGHT,H12,{part:"time"},TORONTO),"6:30 PM"+named(TORONTO,-300));
});

test("a date alone is the hospital's day, in the hospital's date format",()=>{
 assert.equal(showDateTime(NIGHT,H24,{part:"date"},WEST_AFRICA),"12/12/2026");
 assert.equal(showDateTime(NIGHT,{dateFormat:"YYYY-MM-DD",timeFormat:"24H"},{part:"date"},WEST_AFRICA),"2026-12-12");
 assert.equal(showDateTime(NIGHT,{dateFormat:"MM/DD/YYYY",timeFormat:"12H"},{part:"date"},TORONTO),"12/11/2026");
 assert.equal(showDateTime(NIGHT,H24,{part:"date",utc:true},WEST_AFRICA),"11/12/2026 UTC");
 assert.equal(showDateTime("nonsense",H24,{part:"time"},WEST_AFRICA),"—");
});

test("date and time together are unchanged",()=>{
 assert.equal(showDateTime(NIGHT,H24,{},WEST_AFRICA),"12/12/2026 00:30"+named(WEST_AFRICA,60));
 assert.equal(showDateTime(NIGHT,H12,{utc:true},WEST_AFRICA),"11/12/2026 11:30 PM UTC");
});

test("today at the hospital: half past midnight local time is already the new day",()=>{
 assert.equal(facilityDay(NIGHT,WEST_AFRICA),"2026-12-12");
 assert.equal(facilityDay("2026-12-11T22:59:59Z",WEST_AFRICA),"2026-12-11");
 assert.equal(facilityDay(NIGHT,TOKYO),"2026-12-12");
 assert.equal(facilityDay(NIGHT,TORONTO),"2026-12-11");
 assert.equal(facilityDay(NIGHT,"UTC"),"2026-12-11");
 assert.equal(facilityDay(new Date(NIGHT),WEST_AFRICA),"2026-12-12");
 assert.equal(facilityDay(Date.parse(NIGHT),WEST_AFRICA),"2026-12-12");
});

test("while the hospital's zone is not known the day is the one of this device, and nonsense has no day",()=>{
 const d=new Date(NIGHT),device=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
 assert.equal(facilityDay(NIGHT,null),device);assert.equal(facilityDay(NIGHT),device);assert.equal(facilityDay(NIGHT,"No/Zone"),device);
 assert.equal(facilityDay("nonsense",WEST_AFRICA),"");
});

test("a date in words follows the reader's language and the hospital's day",()=>{
 assert.equal(showLongDate(NIGHT,"en",WEST_AFRICA),"12 December 2026");
 assert.equal(showLongDate(NIGHT,"fr",WEST_AFRICA),"12 décembre 2026");
 assert.equal(showLongDate(NIGHT,"en",TORONTO),"11 December 2026");
 assert.equal(showLongDate(NIGHT,"fr",TORONTO),"11 décembre 2026");
 assert.equal(showLongDate("2026-08-03T10:00:00Z","fr",WEST_AFRICA),"3 août 2026");
 assert.equal(showLongDate("nonsense","en",WEST_AFRICA),"—");
});

test("age in whole years on the hospital's day",()=>{
 assert.equal(yearsOld("1990-12-12","2026-12-12"),36,"the birthday itself counts");
 assert.equal(yearsOld("1990-12-12","2026-12-11"),35,"the day before does not");
 assert.equal(yearsOld("2026-12-12","2026-12-12"),0);
 assert.equal(yearsOld("2024-02-29","2025-02-28"),0);assert.equal(yearsOld("2024-02-29","2025-03-01"),1);
 // The night of the birthday: on the hospital's day the patient is a year older than on the UTC day.
 assert.equal(yearsOld("2020-12-12",facilityDay(NIGHT,WEST_AFRICA)),6);assert.equal(yearsOld("2020-12-12",facilityDay(NIGHT,"UTC")),5);
 for(const bad of [["2027-01-01","2026-12-12"],["12/12/1990","2026-12-12"],["1990-12-12",""],["","2026-12-12"],["1990-13-40","2026-12-12"]])assert.equal(yearsOld(bad[0],bad[1]),null,bad.join(" "));
});

test("the shared profile reader gives every screen the hospital's zone, and names no zone itself",()=>{
 const shared=readFileSync(new URL("../apps/web/lib/facility-profile.ts",import.meta.url),"utf8"),pure=readFileSync(new URL("../apps/web/lib/facility-format.ts",import.meta.url),"utf8");
 // Since 27 December 2026 the zone comes from clock(): the profile once read, before that the one given with the page, so server and browser write the same day.
 assert.ok(shared.includes("const clock=()=>current===NEUTRAL_PROFILE&&seeded?seeded:current;"));
 assert.ok(shared.includes("export function facilityToday(zone:string|null=clock().timeZone??null):string{return facilityDay(Date.now(),zone);}"));
 assert.ok(shared.includes("export function showDate(value:string|number|Date,lang:\"en\"|\"fr\",zone:string|null=clock().timeZone??null):string{return showLongDate(value,lang,zone);}"));
 for(const text of [shared,pure])assert.doesNotMatch(text,/(?:Africa|America|Asia|Europe|Australia|Pacific|Atlantic|Indian)\/[A-Z]/,"no time zone is written in the code");
});

test("the 24-hour clock of a moment is on the same zone as its day (booking matches a slot by both)",()=>{
 assert.equal(facilityClockIn("2026-12-22T08:00:00Z",WEST_AFRICA),"09:00");
 assert.equal(facilityDay(NIGHT,WEST_AFRICA)+" "+facilityClockIn(NIGHT,WEST_AFRICA),"2026-12-12 00:30");
 const local=new Date(2026,11,22,9,5);
 for(const zone of [null,undefined,"Not/AZone"])assert.equal(facilityClockIn(local,zone),"09:05","an unknown zone falls back to this machine, never to an empty time");
 assert.equal(facilityClockIn("nonsense",WEST_AFRICA),"");
});

test("a home page shows the hospital's clock without the name of its zone",()=>{
 const f={dateFormat:"DD/MM/YYYY",timeFormat:"24H"},at="2026-12-23T04:21:00Z",zone=["Pacific/Kiritimati","America/New_York"].find(z=>/ \S+\/\S+$/.test(showDateTime(at,f,{},z)));
 assert.ok(zone);
 assert.equal(showDateTime(at,f,{noZone:true},zone)+" "+zone,showDateTime(at,f,{},zone));
});
