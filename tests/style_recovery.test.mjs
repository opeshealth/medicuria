/**
 * A page whose style files were cut off asks for them again a few times, only from the hospital's own address.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {nextStyleAddress,watchStyles,STYLE_TRIES,STYLE_WATCH_SCRIPT} from "../apps/web/lib/style-recovery.mjs";
const O="https://hospital.example";
test("a style file is asked for again a few times, and only from the hospital's own address",()=>{
 assert.equal(nextStyleAddress(O+"/_next/a.css",O),"/_next/a.css?again=1");
 assert.equal(nextStyleAddress(O+"/_next/a.css?again="+(STYLE_TRIES-1),O),"/_next/a.css?again="+STYLE_TRIES);
 assert.equal(nextStyleAddress(O+"/_next/a.css?again="+STYLE_TRIES,O),null);
 assert.equal(nextStyleAddress("https://elsewhere.example/a.css",O),null);
});
function page(links,readyState){
 const on={},added=[];const make=l=>({tagName:"LINK",rel:"stylesheet",dataset:{},after(n){added.push(n);},...l});const all=links.map(make);
 const doc={readyState,addEventListener:(k,f)=>{on[k]=f;},removeEventListener:k=>{delete on[k];},querySelectorAll:()=>all,createElement:()=>make({})};
 const win={location:{origin:O},setTimeout:f=>f(),addEventListener:(k,f)=>{on["win-"+k]=f;},removeEventListener(){}};
 return {doc,win,on,added,all};
}
test("a file that fails while the page is open is asked for once per failure; other elements are left alone",()=>{
 const p=page([{href:O+"/x.css",sheet:{}}],"complete");const stop=watchStyles(p.doc,p.win);
 p.on.error({target:p.all[0]});p.on.error({target:p.all[0]});assert.deepEqual(p.added.map(l=>l.href),["/x.css?again=1"]);
 p.on.error({target:{tagName:"IMG",dataset:{}}});assert.equal(p.added.length,1);
 stop();assert.equal(p.on.error,undefined);
});
test("a file that failed before the watch began is found when the page has loaded; loaded files are not asked again",()=>{
 const p=page([{href:O+"/lost.css",sheet:null},{href:O+"/fine.css",sheet:{}}],"loading");watchStyles(p.doc,p.win);
 assert.equal(p.added.length,0,"not before the page has loaded");p.on["win-load"]();
 assert.deepEqual(p.added.map(l=>l.href),["/lost.css?again=1"]);
});
// T53: the watch waited for the page's script files, so a laboratory home whose style files were cut stayed plain text.
test("the page carries the watch itself: a cut file is asked for at once, six times at most, and never twice with the later watch",()=>{
 const p=page([{href:O+"/lost.css",sheet:null},{href:O+"/fine.css",sheet:{}},{href:"https://elsewhere.example/a.css",sheet:null}],"loading");
 const run=()=>new Function("document","window",STYLE_WATCH_SCRIPT)(p.doc,p.win);run();
 assert.deepEqual(p.added.map(l=>l.href),["/lost.css?again=1"],"before the page has loaded and without any script file");
 watchStyles(p.doc,p.win);p.on["win-load"]();assert.equal(p.added.length,1);
 const q=page([],"loading");new Function("document","window",STYLE_WATCH_SCRIPT)(q.doc,q.win);
 q.on.error({target:{tagName:"IMG",dataset:{}}});assert.equal(q.added.length,0);
 let link={tagName:"LINK",rel:"stylesheet",dataset:{},href:O+"/late.css",after(n){q.added.push(n);}};
 for(let i=0;i<20&&link;i++){const before=q.added.length;q.on.error({target:link});const next=q.added[before];link=next?{...next,tagName:"LINK",dataset:{},href:O+next.href,after(n){q.added.push(n);}}:null;}
 assert.equal(q.added.length,STYLE_TRIES);assert.equal(q.added.at(-1).href,"/late.css?again="+STYLE_TRIES);
 assert.ok(!STYLE_WATCH_SCRIPT.includes("</"));
});
test("the script is part of the server's page, first in the body, and the page's rules let it run",()=>{
 const read=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
 assert.match(read("components/app-shell/StyleRecovery.tsx"),/return <script [^>]*dangerouslySetInnerHTML=\{\{__html:STYLE_WATCH_SCRIPT\}\}/);
 assert.match(read("app/layout.tsx"),/<body><StyleRecovery\/>/);assert.match(read("next.config.ts"),/script-src 'self' 'unsafe-inline'/);
});
