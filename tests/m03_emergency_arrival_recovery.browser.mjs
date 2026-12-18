// Exercises the real queue and intake components with synthetic, controlled HTTP replies.
import assert from "node:assert/strict";
import {withIntakeBrowser} from "./m03_intake_browser_harness.mjs";

await withIntakeBrowser(async({browser,origin})=>{
  for(const lang of ["en","fr"]){
    const context=await browser.newContext({viewport:{width:lang==="fr"?320:1280,height:900}});
    await context.addInitScript(language=>window.localStorage.setItem("synq_lang",language),lang);
    const page=await context.newPage();page.setDefaultTimeout(7000);
    const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
    await page.goto(origin+"/workforce/triage/triage-queue");
    // The queue no longer carries its own link to emergency intake: the sidebar is the one place for it (32b074062). The queue must
    // not offer a second one, and the test opens the intake page at its own address.
    await page.getByRole("heading").first().waitFor();
    assert.equal(await page.getByRole("link",{name:lang==="fr"?"Ouvrir une admission en urgence":"Open emergency intake"}).count(),0);
    await page.goto(origin+"/workforce/triage/emergency-intake");
    const receipt={patientId:"81111111-1111-4111-8111-111111111111",caseId:"82222222-2222-4222-8222-222222222222",identityStatus:"PROVISIONAL",stage:"ARRIVED",revision:1,replay:true};
    const bodies=[];const commits=new Set();
    await page.route("**/api/clinical/triage/emergency-intake",async route=>{
      const body=route.request().postData();bodies.push(body);commits.add(JSON.parse(body).commandId);
      if(bodies.length===1)return route.abort("connectionreset");
      return route.fulfill({json:receipt});
    });
    const submit=page.locator('button[type="submit"]');
    await submit.click();
    await page.getByRole("alert").filter({hasText:lang==="fr"?"reste à confirmer":"unconfirmed"}).waitFor();
    assert.equal(await page.locator("#ei-name").isDisabled(),true);
    assert.equal(JSON.parse(bodies[0]).birthInformation,"UNKNOWN");
    assert.deepEqual(Object.keys(JSON.parse(bodies[0])).sort(),["arrivalMode","birthInformation","commandId","language"]);
    await page.getByRole("button",{name:lang==="fr"?"Renvoyer la demande initiale":"Retry the original registration"}).click();
    const assessment=page.getByRole("link",{name:lang==="fr"?"Commencer l’évaluation de triage":"Start triage assessment"});
    await assessment.waitFor();
    const href=new URL(await assessment.getAttribute("href"),origin);
    assert.equal(href.searchParams.get("patient"),receipt.patientId);
    assert.equal(href.searchParams.get("case"),receipt.caseId);
    assert.equal(await page.getByText(receipt.caseId,{exact:true}).count(),0);
    assert.equal(bodies.length,2);assert.equal(bodies[0],bodies[1]);assert.equal(commits.size,1);
    assert.equal(await submit.count(),0);
    await page.getByRole("button",{name:lang==="fr"?"Enregistrer une autre arrivée":"Register another arrival"}).click();
    assert.equal(await assessment.count(),0);
    assert.equal(await page.locator("#ei-name").inputValue(),"");
    assert.equal(await page.getByText(receipt.caseId,{exact:true}).count(),0);
    await page.unroute("**/api/clinical/triage/emergency-intake");
    let malformedRequests=0;
    await page.route("**/api/clinical/triage/emergency-intake",route=>{
      malformedRequests++;
      return route.fulfill({json:{...receipt,caseId:"invalid"}});
    });
    await submit.click();
    await page.getByRole("alert").filter({hasText:lang==="fr"?"reste à confirmer":"unconfirmed"}).waitFor();
    assert.equal(await page.locator("#ei-name").isDisabled(),true);
    await page.getByRole("button",{name:lang==="fr"?"Enregistrer un autre patient":"Register a different patient"}).click();
    await page.getByRole("dialog").getByText(lang==="fr"?"Annuler":"Cancel",{exact:true}).click();
    assert.equal(await page.locator("#ei-name").isDisabled(),true);
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=rotated-test-session; Path=/; Secure; SameSite=Strict";});
    await submit.click();
    await page.getByRole("alert").filter({hasText:lang==="fr"?"Vérifiez l’arrivée précédente":"Check the previous arrival"}).waitFor();
    assert.equal(malformedRequests,1,"changing the session must not retransmit the previous arrival");
    assert.equal(await page.locator("#ei-name").isEnabled(),true);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(lang+" passed: queue entry, unknown identity, lost reply, exact replay, receipt, next arrival, malformed receipt, cancel, changed session.");
  }
});
