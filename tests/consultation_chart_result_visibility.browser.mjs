// Exercise the real visit chart against controlled lab and dispensing responses.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../", import.meta.url));
const web = path.join(root, "apps/web");
const temporary = await mkdtemp(path.join(tmpdir(), "medicuria-chart-results-"));
const patient = "11111111-1111-4111-8111-111111111111";
const encounter = "22222222-2222-4222-8222-222222222222";
const populated = "33333333-3333-4333-8333-333333333333";
const unreadable = "44444444-4444-4444-8444-444444444444";
const empty = "55555555-5555-4555-8555-555555555555";
let browser;

try {
  const entry = path.join(temporary, "entry.tsx");
  const loader = path.join(temporary, "loader.cjs");
  const blank = path.join(temporary, "styles.cjs");
  const link = path.join(temporary, "link.cjs");
  await writeFile(link, `const React=require(${JSON.stringify(require.resolve("react",{paths:[web]}))});
    module.exports=function Link({children,...props}){return React.createElement("a",props,children);};`);
  await writeFile(blank, "module.exports = function () { return 'module.exports = {}'; };");
  await writeFile(loader, `const ts=require(${JSON.stringify(require.resolve("typescript"))});
    module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,
      compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;};`);
  await writeFile(entry, `import React from 'react'; import {createRoot} from 'react-dom/client';
    import Chart from ${JSON.stringify(path.join(web, "components/consultation/ConsultationOverview.tsx"))};
    createRoot(document.body.appendChild(document.createElement('main'))).render(
      <Chart patientId="${patient}" encounterId="${encounter}" locale="en"/>);`);
  const webpack = require("next/dist/compiled/webpack/webpack").webpack;
  await new Promise((resolve, reject) => webpack({
    mode:"development", entry, devtool:false, output:{path:temporary, filename:"bundle.js"},
    resolve:{extensions:[".tsx",".ts",".js",".mjs"],modules:[path.join(root,"node_modules"),"node_modules"],
      alias:{"next/link$":link,...Object.fromEntries(["react","react-dom"].map(name=>[name,path.dirname(require.resolve(name+"/package.json",{paths:[web]}))]))}},
    module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:blank}]},performance:{hints:false}
  }, (err, stats) => err || stats.hasErrors() ? reject(err || Error(stats.toString({all:false,errors:true}))) : resolve()));
  const bundle = await readFile(path.join(temporary,"bundle.js"));
  browser = await require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core").chromium.launch({
    headless:true,...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:"chrome"})
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => {errors.push(error.message);console.error(error.message);});
  const otherVisit = "66666666-6666-4666-8666-666666666666";
  const otherPatient = "77777777-7777-4777-8777-777777777777";
  await page.route("https://chart.fixture/**", async route => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === "/") return route.fulfill({contentType:"text/html",body:'<!doctype html><body><script src="/bundle.js"></script>'});
    if (p === "/bundle.js") return route.fulfill({contentType:"text/javascript",body:bundle});
    if (p === "/api/lab/proxy/patients/"+patient+"/orders")
      return route.fulfill({json:{orders:[
        {orderId:populated,patientId:patient,encounterId:encounter,testCodes:["Current test"],status:"RECEIVED"},
        {orderId:unreadable,patientId:patient,encounterId:otherVisit,testCodes:["Previous test"],status:"RECEIVED"},
        {orderId:empty,patientId:patient,testCodes:["Unlinked test"],status:"RECEIVED"},
        {orderId:otherPatient,patientId:otherPatient,encounterId:encounter,testCodes:["Foreign patient test"],status:"RECEIVED"}
      ]}});
    if(p==="/api/imaging/proxy/worklists/requests")
      return route.fulfill({json:{items:[
        {requestId:populated,patientId:patient,encounterId:encounter,procedureDisplay:"Current imaging"},
        {requestId:unreadable,patientId:patient,encounterId:otherVisit,procedureDisplay:"Other imaging"},
        {requestId:otherPatient,patientId:otherPatient,encounterId:encounter,procedureDisplay:"Foreign imaging"}
      ]}});
    if(p==="/api/imaging/proxy/worklists/results")
      return route.fulfill({json:{items:[{versionId:empty,requestId:empty,patientId:patient,procedureDisplay:"Unlinked imaging"}]}});
    if(p==="/api/referrals/proxy/page")return route.fulfill({json:{items:[]}});
    if(p==="/api/scheduling/proxy/appointments/page")
      return route.fulfill({json:{items:[{id:populated,patient_ref:patient,resource_code:"Synthetic clinic",status:"BOOKED"}]}});
    if (p === "/api/medication/proxy/patientOrders/"+patient)
      return route.fulfill({json:{orders:[unreadable,empty].map(orderId=>({orderId,medication:orderId,status:"ACTIVE"}))}});
    if (p.endsWith(unreadable+"/results") || p.endsWith(unreadable+"/dispenses"))
      return route.fulfill({status:503,json:{error:"unavailable"}});
    if (p.endsWith(empty+"/results")) return route.fulfill({json:{results:[]}});
    if (p.endsWith(empty+"/dispenses")) return route.fulfill({json:{dispenses:[]}});
    if (p.endsWith(populated+"/results"))
      return route.fulfill({json:{results:["VERIFIED","AMENDED","ENTERED",null].map((status,i)=>({
        resultId:"test-result-"+i,testCode:"TEST",analyteCode:"Analyte",valueText:"SYNTHETIC "+(status??"UNKNOWN"),status
      }))}});
    return route.fulfill({status:404,json:{error:"unconfigured_fixture_read"}});
  });
  await page.goto("https://chart.fixture/");
  await page.getByRole("tab",{name:/Lab and imaging/}).click();
  await page.getByText("SYNTHETIC VERIFIED",{exact:true}).waitFor();
  for (const status of ["UNKNOWN","ENTERED","AMENDED"])
    assert.equal(await page.getByText("SYNTHETIC "+status,{exact:true}).count(),0);
  await page.getByText("Details unavailable",{exact:true}).waitFor();
  await page.getByText("Waiting for verified results.",{exact:true}).waitFor();
  for(const [name,scope] of [["Current test","This visit"],["Previous test","Another visit"],["Unlinked test","Visit unconfirmed"]]){
    const order=page.locator("article").filter({hasText:name});
    assert.equal(await order.getByText(scope,{exact:true}).count(),1,name);
  }
  for(const [name,scope] of [["Current imaging","This visit"],["Other imaging","Another visit"],["Unlinked imaging","Visit unconfirmed"]]){
    const request=page.getByRole("row").filter({hasText:name});
    assert.equal(await request.getByText(scope,{exact:true}).count(),1,name);
  }
  assert.equal(await page.getByText("Foreign patient test",{exact:true}).count(),0);
  assert.equal(await page.getByText("Foreign imaging",{exact:true}).count(),0);
  await page.getByRole("tab",{name:/Medicines/}).click();
  await page.getByRole("heading",{name:"Medicines and dispensing across visits"}).waitFor();
  await page.getByText("Not yet dispensed",{exact:true}).waitFor();
  await page.getByText("Details unavailable",{exact:true}).waitFor();
  await page.getByRole("tab",{name:/Referrals and follow-up/}).click();
  await page.getByRole("heading",{name:"Referral worklist for this patient across visits"}).waitFor();
  await page.getByText("No matching referral in the loaded worklist.",{exact:true}).waitFor();
  await page.getByText("Synthetic clinic",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log("PASS: current verified laboratory values, successful empty reads and unavailable pharmacy/laboratory details; two visits, unlinked records, different patient, and patient-wide medicines/referrals/scheduling");
} finally {
  await browser?.close();
  await rm(temporary,{recursive:true,force:true});
}
