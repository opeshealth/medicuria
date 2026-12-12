// Nurse side of "triage -> doctor's queue": sign and send in one action, the answer in words, a lost reply repeated unchanged, and the
// triage queue's next step, in English at 1280px and French at 375px. The cases live in m03_sign_and_send_harness.mjs; this file only
// supplies the browser. Synthetic data only; not clinical, security or production acceptance.
import {createRequire} from "node:module";
import {runSignAndSendCases} from "./m03_sign_and_send_harness.mjs";

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
try{
 const passed=await runSignAndSendCases(async({width,height})=>{
  const page=await browser.newPage({viewport:{width,height}});
  // SHOTS_DIR set: a case may save a full-page screenshot for review.
  return {goto:url=>page.goto(url),evaluate:expression=>page.evaluate(expression),close:()=>page.close(),
   shot:name=>process.env.SHOTS_DIR?page.screenshot({path:process.env.SHOTS_DIR+"/"+name+".png",fullPage:true}):Promise.resolve()};
 });
 console.log(passed+" sign-and-send cases passed (English at 1280px, French at 375px).");
}finally{await browser.close();}
