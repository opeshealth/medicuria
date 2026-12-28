// Setting "Reception may publish, block and reopen slots" switched off, 27 December 2026: the page says why the buttons are gone. The service's own
// refusal is tested in SchedulingReceptionPublishSettingIntegrationTest.
import test from "node:test";
import assert from "node:assert/strict";
import {load,mount,settle,press,serve,h} from "./one_press_harness.mjs";
const slot={id:"1f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",status:"OPEN",version:1,resource_id:"2f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",resource_code:"GENERAL",name_en:"General",name_fr:"Générale",starts_at:"2099-01-02T08:00:00Z",ends_at:"2099-01-02T08:30:00Z"};
const slots=async(answer,lang="en")=>{
 serve(url=>url.includes("reception-publish-settings")?{body:answer}:url.includes("/proxy/slots")?{body:{items:[slot]}}:{body:{items:[]}});
 const {ReceptionPage}=load("apps/web/components/dashboards/office/ReceptionPages.tsx");
 const ctx={lang,day:{kind:"ready",day:{arrivals:[],canIdentify:true,canRegister:true,points:[]}},read:async()=>{},points:{kind:"loading"},why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:"Africa/Douala",can:()=>true,
  appts:{phase:"loading",rows:[],left:null},go(){},charts:{},params:{get:()=>null}};
 const p=await mount(h(ReceptionPage,{page:"appointments",ctx}));await settle();
 const tab=[...p.host.querySelectorAll("button")].find(b=>b.textContent.trim()===(lang==="fr"?"Créneaux":"Clinic slots")||/slots/.test([...b.attributes].map(a=>a.value).join(" ")));
 assert.ok(tab,"the slots tab");await press(tab);for(let i=0;i<4;i++)await settle();return p.host;};
const publish=host=>[...host.querySelectorAll("button")].some(b=>/^(Publish a slot|Publier un créneau)/.test(b.textContent.trim()));

test("off: no publish and no block button, and the page says why in both languages",async()=>{
 for(const [lang,words] of [["en",/reception does not publish, block or reopen slots/],["fr",/l’accueil ne publie, ne bloque et ne rouvre pas/]]){
  const host=await slots({mode:"OFF",viewerMayPublish:false,viewerMayBlock:false},lang);
  assert.match(host.textContent,words);assert.equal(publish(host),false);assert.equal(host.querySelector("[data-reception-slot-block]"),null);
 }
});
test("on, or off for a person who keeps the right: the buttons stand and nothing is explained",async()=>{
 for(const mode of ["ON","OFF"]){
  const host=await slots({mode,viewerMayPublish:true,viewerMayBlock:true});
  assert.ok(publish(host));assert.ok(host.querySelector("[data-reception-slot-block]"));assert.doesNotMatch(host.textContent,/reception does not publish/);
 }
});
