// The staff app on the sign-in page: which address is offered, and that the page shows the code and the button in both languages.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {STAFF_APP_DEFAULT,staffAppAddress} from "../apps/web/lib/staff-app-download.mjs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
test("the usual address, a hospital's own copy, or nothing at all",()=>{
 assert.equal(staffAppAddress({}),STAFF_APP_DEFAULT);
 assert.equal(staffAppAddress({MEDICURIA_STAFF_APP_URL:"https://hospital.test/app.apk"}),"https://hospital.test/app.apk");
 for(const no of ["off","OFF","http://hospital.test/app.apk","javascript:alert(1)","https://u:p@hospital.test/a.apk","app.apk"])assert.equal(staffAppAddress({MEDICURIA_STAFF_APP_URL:no}),null,no);
});
test("the register gives the same usual address as the code",()=>{
 assert.equal(JSON.parse(read("registers/facility-settings.d/staff-app-download.json"))[0].default,STAFF_APP_DEFAULT);
});
test("the sign-in page offers it, with every word in English and French",()=>{
 assert.match(read("apps/web/app/login/page.tsx"),/<StaffAppDownload settings=\{display\} words=/);
 const words=read("apps/web/app/login/login-text.ts");
 for(const k of ["appTitle","appScan","appTap","appButton","appCode"])assert.equal(words.split(k+":").length-1,2,k);
});
test("the code keeps its own size: the gate's icon rule must not shrink it to 20 pixels",()=>{
 assert.match(read("apps/web/app/login/login.module.css"),/:global\(#gate\.gx\) \.app \.appCode\{[^}]*width:112px;height:112px/);
});

test("on a phone the sign-in form never grows wider than the screen", () => {
  const phone = readFileSync(new URL("../apps/web/app/login/login.module.css", import.meta.url), "utf8").split("@media(max-width:600px)").slice(1).join("");
  assert.match(phone, /\.gform\)\{min-width:0\}/);
  assert.match(phone, /gx-forgot\)\{white-space:normal/);
});
