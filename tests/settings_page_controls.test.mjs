// The settings page draws each registered setting with the control that fits it (owner, 26 December 2026: "a real setting page").
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bytesOf,differs,fieldControl,inBytes,megabytes,nameAndWords,numberControl,offMeans,ownField,sizeWords,switchHelp,unitOf} from "../apps/web/lib/facility-configuration/setting-view.ts";
const all=JSON.parse(readFileSync(new URL("../apps/web/lib/facility-configuration/facility-settings.json",import.meta.url),"utf8"));
test("the words of the numbers leave the name of the setting",()=>{
 const {name,words}=nameAndWords("Discounts need approval (1 = yes, 0 = no: the cashier decides)");
 assert.equal(name,"Discounts need approval");assert.deepEqual(words,{1:"yes",0:"no: the cashier decides"});assert.equal(offMeans(words),"The cashier decides");
 assert.equal(nameAndWords("Fever from (tenths of °C, 380 = 38.0 °C)").name,"Fever from (tenths of °C, 380 = 38.0 °C)");
 assert.equal(nameAndWords("Time to present a proof (minutes)").name,"Time to present a proof (minutes)");
});
test("a number that is only yes or no is a switch, a few named numbers are a list, the rest is a number",()=>{
 assert.equal(numberControl(0,1,{}).kind,"switch");assert.equal(numberControl(0,1,{1:"oui",0:"non"}).kind,"switch");
 assert.deepEqual(numberControl(0,2,{0:"a",1:"b",2:"c"}).options.map(o=>o.label),["A","B","C"]);
 assert.equal(numberControl(1,7,{1:"Monday"}).kind,"number");assert.equal(numberControl(5,60,{}).kind,"number");
});
test("both languages give every setting the same control, and no name keeps the numbers of a yes or no",()=>{
 for(const s of all){
  const [en,fr]=[s.labelEn,s.labelFr].map(nameAndWords),f=ownField(s);
  const kind=w=>s.web.module?/^integer$/i.test(s.type)?numberControl(s.min,s.max,w).kind:s.type:f?fieldControl(f,w,(_,o)=>o).kind:"form";
  assert.equal(kind(en.words),kind(fr.words),s.key);
  if(kind(en.words)==="switch")for(const n of [en.name,fr.name])assert.doesNotMatch(n,/\b[01] ?[=:]/,s.key);
 }
});
test("the unit stands beside the number only when the label names it as the unit",()=>{
 assert.equal(unitOf("Time to present a proof (minutes)","fr"),"min");assert.equal(unitOf("Low oxygen below (%)","en"),"%");
 assert.equal(unitOf("Patient searches one person may make in a minute","en"),"");
});
test("a value is told apart from the standard one, and never guessed",()=>{
 assert.equal(differs({default:1},true),false);assert.equal(differs({default:30},45),true);assert.equal(differs({default:30},undefined),null);assert.equal(differs({type:"secret",default:"a"},"b"),null);
});
test("a change is never saved by the touch of a switch: it asks for the reason, and twice when it switches off a safety check",()=>{
 const c=readFileSync(new URL("../apps/web/components/facility-configuration/SettingControl.tsx",import.meta.url),"utf8");
 assert.match(c,/onChange=\{on=>set\(on\?"1":"0"\)\}/);assert.match(c,/if\(danger\)setAsking\(true\);else void save\(\)/);assert.match(c,/inline\.why&&/);
});
test("a switch's help says on and off, and a file size is read in megabytes",()=>{
 assert.equal(switchHelp("1: the patient goes on. 0: the patient waits.","On","Off"),"On: the patient goes on. Off: the patient waits.");
 for(const s of all)if(s.min===0&&s.max===1&&s.helpEn)assert.doesNotMatch(switchHelp(s.helpEn,"On","Off"),/(^|\s)[01] ?[:=]/,s.key);
 assert.equal(sizeWords("Largest file, in bytes","5242880","en"),"5 MB");assert.equal(sizeWords("Plus gros fichier, en octets","5242880","fr"),"5 Mo");assert.equal(sizeWords("Days","5","en"),"");
});
test("a file size is typed in megabytes and sent in whole bytes, and its name does not say bytes",()=>{
 const sizes=all.filter(s=>s.web.module&&inBytes(s.labelEn));assert.ok(sizes.length>=3);
 for(const s of sizes){
  assert.equal(bytesOf(megabytes(String(s.default),"fr")),String(s.default),s.key);assert.equal(bytesOf(megabytes(String(s.max),"en")),String(s.max),s.key);
  assert.ok(Number(bytesOf(megabytes(String(s.min),"en")))>=s.min,s.key);
  for(const l of [s.labelEn,s.labelFr]){assert.ok(inBytes(l),s.key);assert.doesNotMatch(nameAndWords(l).name,/bytes|octets|\s,|,$/,s.key);}
 }
 assert.equal(megabytes("1572864","fr"),"1,5");assert.equal(bytesOf("1,5"),"1572864");assert.equal(bytesOf(" 1.5 "),"1572864");
 for(const bad of ["","abc","-1","1.","1 000"])assert.equal(bytesOf(bad),"",bad);
});
test("a value no service uses yet is shown without a way to change it, in the control panel and on the pay page",()=>{
 const text=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8"),unused=all.filter(s=>/\(not in use yet\)/i.test(s.labelEn));
 assert.deepEqual(unused.map(s=>s.key).sort(),["pay_currency","pay_day_of_month","pay_hours_per_month","payroll_cutoff_day","thirteenth_month_enabled"]);
 assert.match(text("facility-configuration/SettingsRegister.tsx"),/mayChange=!unused&&changeable\(/);assert.match(text("hr/pay/Misc.tsx"),/live=!NOT_USED\.has\(r\.k\)&&/);
});
test("the request for a vehicle at departure can be switched off by the hospital",()=>{
 const s=all.find(x=>x.key==="handover_requests_transport");
 assert.equal(s.default,true);assert.equal(s.web.write.fixed.key,s.key);assert.equal(s.web.write.secondPersonFrom,"changesNeedSecond");
});
test("the control panel follows the room it has, and its controls are 48px on a phone",()=>{
 const css=f=>readFileSync(new URL("../apps/web/components/facility-configuration/"+f,import.meta.url),"utf8");
 assert.match(css("facility-configuration.module.css"),/\.room\{container-type:inline-size/);assert.match(css("facility-configuration.module.css"),/@container \(min-width:900px\)/);
 assert.match(css("control-panel/Server.module.css"),/@container \(min-width:760px\)/);
 assert.match(css("control-panel/control-panel.module.css"),/@media\(max-width:767px\)\{\.tabs button,\.sw,\.fl input[^}]*min-height:var\(--control-height-bedside\)/);
});
