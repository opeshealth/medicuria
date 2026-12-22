import test from "node:test";
import assert from "node:assert/strict";
import {nextStyleAddress,watchStyles,STYLE_TRIES} from "../apps/web/lib/style-recovery.mjs";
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
