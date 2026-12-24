/**
 * The privacy notice in both languages with the hospital's own name or text, and its links from sign-in, portal and profile.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {privacyNotice,STANDARD_VERSION} from "../apps/web/lib/privacy/notice.mjs";
import {boundedText} from "../apps/web/lib/bounded-text.mjs";
import {isAllowed} from "../apps/web/lib/privacy/proxy-policy.ts";
const hospital={hospitalName:"Synthetic Hospital",address:"Road 1",phone:"+000",email:null};

test("the standard notice exists in both languages with the same parts and the hospital's own name",()=>{
 const en=privacyNotice("en",hospital),fr=privacyNotice("fr",hospital);
 assert.equal(en.version,STANDARD_VERSION);assert.equal(en.sections.length,fr.sections.length);
 for(const n of [en,fr]){const all=n.sections.flat().join(" ");assert.ok(all.includes("Synthetic Hospital")&&all.includes("Road 1 · +000"));assert.ok(!/[{}]/.test(all));}
 assert.ok(!/[{}]|null/.test(privacyNotice("en",null).sections.flat().join(" ")));
});
test("a hospital's own text replaces the standard one, language by language",()=>{
 const env={MEDICURIA_PRIVACY_NOTICE_FR:"Un.\n\nDeux. || Trois.",MEDICURIA_PRIVACY_NOTICE_VERSION:"2027-1"};
 assert.deepEqual(privacyNotice("fr",hospital,env),{version:"2027-1",own:true,sections:[[null,"Un."],[null,"Deux."],[null,"Trois."]]});
 assert.equal(privacyNotice("en",hospital,env).own,false);
});
test("the notice is linked from sign-in, the portal and the profile",()=>{
 for(const f of ["app/login/page.tsx","app/portal/page.tsx","components/privacy/PrivacyNoticeLink.tsx"])assert.ok(readFileSync("apps/web/"+f,"utf8").includes("/privacy-notice?lang="),f);
});
test("the breach record is reachable through the proxy, and nothing wider",()=>{
 const id="11111111-1111-4111-8111-111111111111";
 assert.ok(isAllowed("GET","cases/"+id+"/breach")&&isAllowed("POST","cases/"+id+"/breach"));
 assert.ok(!isAllowed("GET","cases/"+id)&&!isAllowed("GET","cases/"+id+"/close"));
});
test("a body is read only up to its limit",async()=>{
 const body=text=>new Request("https://web.example.test/",{method:"POST",body:text});
 assert.equal(await boundedText(body("é"),2),"é");assert.equal(await boundedText(body("abc"),2),null);
 assert.equal(await boundedText(new Request("https://web.example.test/"),2),"");
});
