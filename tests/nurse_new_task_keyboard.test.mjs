// The nurse's new-task page, opened by its address: the form is drawn only after the session and the lists have answered. By then a person may
// already have used the keyboard, so the late form must leave the focus where that person put it. After a press on New task it opens ready to write.
import test,{after} from "node:test";
import assert from "node:assert/strict";
import {dom,h,load,mount,press,serve,settle} from "./one_press_harness.mjs";
globalThis.HTMLAnchorElement=dom.window.HTMLAnchorElement;
after(()=>dom.window.close());
const {NursingWorkbench}=load("apps/web/components/nursing/NursingWorkbench.tsx");
const what=()=>document.getElementById("nt-new-what");
/** What the skip link leaves behind: the focus on the content of the page. */
const content=()=>{const main=document.createElement("main");main.id="app-content";main.tabIndex=-1;document.body.prepend(main);main.focus();return main;};
serve(url=>/session/.test(url)?{body:{authenticated:true}}:{body:{tasks:[],items:[],wards:[],entries:[]}});

test("opened by its address, the late form leaves the focus of the person alone, and New task then goes to the first question",async()=>{
 const main=content();
 try{
  const page=await mount(h(NursingWorkbench,{screen:"M10-S02",drawnOnly:true}));await settle();
  assert.ok(what(),"the form is open");
  assert.equal(document.activeElement?.id,"app-content");
  await press(page.host.querySelector("[data-nurse-new-task-open]"));
  assert.equal(document.activeElement?.id,"nt-new-what","a press on New task goes to the open form");
 }finally{main.remove();}
});

test("opened by New task on the list of tasks, the form is ready to write",async()=>{
 const page=await mount(h(NursingWorkbench,{screen:"M10-S03",drawnOnly:true}));await settle();
 assert.equal(what(),null);
 await press(page.host.querySelector("[data-nurse-new-task-open]"));
 assert.equal(document.activeElement?.id,"nt-new-what");
});
