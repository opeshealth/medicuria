// "Follow-up" in the consultation: a phone number the appointment service would refuse is said beside the number, not as "check the date and the reason".
import test from "node:test";
import assert from "node:assert/strict";
import {load,mount,press,change,button,serve,h} from "./one_press_harness.mjs";
const P="1f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",V="2f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
async function drawer(lang){
 const sent=[];serve((url,init)=>{if(!url.includes("follow-ups"))return null;sent.push(JSON.parse(init.body));return {status:201,body:{id:V}};});
 const {FollowUpDrawer}=load("apps/web/components/encounters/FollowUpDrawer.tsx");
 const page=await mount(h(FollowUpDrawer,{patient:P,encounter:V,name:"Synthetic One",lang,onClose(){}}));
 await press(button(document.body,/^(In 1 week|Dans 1 semaine)$/));await change(document.querySelector("#cw-fu-why"),"Check blood pressure");
 if(!document.querySelector("#cw-fu-phone"))await press(button(document.body,/details|détails/i));
 return {sent,page,save:()=>press(button(document.body,/^(Save follow-up|Enregistrer le suivi)$/))};
}
test("a number written with dots or a stroke is sent in the form the service accepts",async()=>{
 const d=await drawer("en");await change(document.querySelector("#cw-fu-phone"),"677.12.34.56");await d.save();
 assert.equal(d.sent.length,1);assert.equal(d.sent[0].contactPhone,"+237 677123456");
});
for(const [lang,words] of [["en",/phone number with digits/],["fr",/numéro de téléphone avec des chiffres/]])test("words in place of a number are refused before sending ("+lang+")",async()=>{
 const d=await drawer(lang);await change(document.querySelector("#cw-fu-phone"),"ask the sister");await d.save();
 assert.equal(d.sent.length,0);assert.match(document.body.textContent,words);
});
