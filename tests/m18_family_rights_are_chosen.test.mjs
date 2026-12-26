/** Family rights are chosen from the rights the portal service checks, never typed; an unknown saved code says that it gives no right. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PORTAL_RIGHTS,isPortalRight,rightWord} from "../apps/web/lib/patient-portal/words.ts";
import {stateLabel} from "../apps/web/lib/clinical/server-message.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");

test("the choice holds exactly the rights the service checks",()=>{
 const java=read("services/portal-core/src/main/java/org/medicuria/portal/PatientStore.java");
 const known=[...java.matchAll(/\bSCOPE_[A-Z]+="([A-Z_]+)"/g)].map(m=>m[1]).sort();
 assert.ok(known.length>0);
 assert.deepEqual(Object.keys(PORTAL_RIGHTS).sort(),known);
});
test("each right has its words in English and French, and an unknown code gives no right",()=>{
 for(const code of Object.keys(PORTAL_RIGHTS)){const en=rightWord(code,"en"),fr=rightWord(code,"fr");assert.ok(en&&fr&&en!==fr,code);assert.doesNotMatch(en+fr,/no right|aucun droit|_/);}
 assert.equal(rightWord("PARENT","en"),"Parent (gives no right)");
 assert.match(rightWord("VOIR_LE_DOSSIER","fr"),/ne donne aucun droit/);
 assert.equal(isPortalRight("toString"),false);
});
test("the settings page saves the exact code and the grant form offers only rights that work",()=>{
 const desk=read("apps/web/components/patient-portal/PortalStaffDesk.tsx"),grant=read("apps/web/components/patient-portal/ProxyAccessWorkbench.tsx");
 assert.ok(desk.includes("const code=rights?entry:toCode(entry);")&&desk.includes("<option key={c} value={c}>{rightWord(c,lang)}</option>"));
 assert.ok(grant.includes('c.active&&c.kind==="SCOPE"&&isPortalRight(c.code)'));
});
test("the referral list says who has the next step in both languages, and its own rows are outgoing",()=>{
 assert.equal(stateLabel("REFERRING","fr"),"Équipe d’origine");assert.equal(stateLabel("RECEIVING","fr"),"Équipe d’accueil");
 assert.ok(read("apps/web/components/drawn-support/register/connect-referrals.ts").includes('const worklistFields=(raw:Row)=>({f0:"",f1:"Outgoing",'));
});
