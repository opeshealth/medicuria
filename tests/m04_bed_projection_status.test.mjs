/**
 * The bed board says when its figures are late or not known, and never shows old figures as the present.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {projectionNotice,readNotice,READ_LIMIT_MS} from "../apps/web/lib/beds/projection-status.ts";
const p=(state,extra={})=>({state,worker:"RUNNING",pendingChanges:0,lagSeconds:0,lastAppliedAt:null,...extra});

test("a stopped or late bed status feed is named in both languages, with the backlog",()=>{
 const en=projectionNotice(p("NOT_RUNNING",{pendingChanges:3,lagSeconds:725,lastAppliedAt:"2026-12-03T08:00:00Z"}),"en");
 assert.equal(en.warn,true);assert.match(en.message,/not running.*old occupancy.*waiting: 3\. Oldest: 12 min\. Last change applied:/);
 const fr=projectionNotice(p("STALE",{pendingChanges:1,lagSeconds:61}),"fr");
 assert.equal(fr.warn,true);assert.match(fr.message,/en retard.*ancienne occupation.*en attente : 1\. Le plus ancien : 1 min/);
 for(const lang of ["en","fr"])for(const s of ["CURRENT","CATCHING_UP"])assert.equal(projectionNotice(p(s),lang).warn,false);
});

test("an absent, malformed or unmeasured state is unknown, never current",()=>{
 for(const v of [undefined,null,{},p("toString"),p("ready"),p("UNKNOWN",{pendingChanges:null,lagSeconds:null})]){
  const n=projectionNotice(v,"en");assert.equal(n.state,"UNKNOWN");assert.equal(n.warn,true);assert.match(n.message,/cannot be checked/);
 }
});

test("board figures stop being presented as the present situation once they age",()=>{
 const at="2026-12-03T08:00:00Z";
 assert.equal(readNotice(at,1000,1000+READ_LIMIT_MS,"en").old,false);
 const old=readNotice(at,1000,1001+READ_LIMIT_MS,"en");assert.equal(old.old,true);assert.match(old.message,/may have changed\. Refresh/);
 assert.match(readNotice(at,0,READ_LIMIT_MS+1,"fr").message,/ont pu changer\. Actualisez/);
 assert.equal(readNotice(undefined,0,0,"en").old,true,"figures without a server time are not shown as live");
});

test("the bed board shows both notices and drops earlier beds after a failed read",()=>{
 const ui=readFileSync("apps/web/components/beds/BedBoard.tsx","utf8");
 for(const m of ["projectionNotice(source.bedProjection,lang,at)","readNotice(source.asOf,source.readAt,tick,lang,at)","showTime(d,{seconds:true})","data-bed-projection-state={feed.state}","{read.message}","{feed.message}",'setWards([]);setWard("");setBeds([]);setBed(null);setSource(null);',"onRetry={()=>void refresh()}"])assert.ok(ui.includes(m),m);
});
