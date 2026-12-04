// SYNTHETIC-DATA ONLY. Signs in through each demo card on the running demo stack and screenshots that role's home at desktop, tablet and phone widths,
// printing the landing path and any horizontal overflow. Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, E2E_OUT, ROLES (comma list), SIZES, TEXT (characters of main text to print).
const path=require("node:path");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH);
const {revealAccount}=require("../deploy/synthetic/e2e/reveal-account.cjs");
const WEB="https://medicuria.hospital:13443",OUT=process.env.E2E_OUT;
const roles=(process.env.ROLES||"doctor,nurse,ward-manager").split(",");
const sizes={desktop:[1440,900],tablet:[820,1180],mobile:[390,844]};
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:["--host-resolver-rules=MAP medicuria.hospital 127.0.0.1:13443, MAP oidc-synthetic.test 127.0.0.1:443","--no-sandbox"]});
 for(const role of roles){
  const c=await b.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});const p=await c.newPage();
  try{
   await p.goto(WEB+"/login",{waitUntil:"domcontentloaded"});
   const card=await revealAccount(p,p.locator(`button[data-demo-role="${role}"]`));
   await Promise.all([p.waitForURL(u=>u.pathname!=="/login"&&u.origin===WEB,{timeout:30000}),card.click()]);
   await p.waitForLoadState("networkidle",{timeout:25000}).catch(()=>{});
   await p.waitForTimeout(2500);
   for(const [n,[w,h]] of Object.entries(sizes)){
    if(process.env.SIZES&&!process.env.SIZES.split(",").includes(n))continue;
    await p.setViewportSize({width:w,height:h});await p.waitForTimeout(600);
    const over=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    await p.screenshot({path:path.join(OUT,`${role}-${n}.png`),fullPage:true});
    console.log(`${role} ${n} url=${new URL(p.url()).pathname} hscroll=${over}`);
   }
   if(process.env.TEXT){const t=await p.locator("main").first().innerText();console.log("---"+role+"\n"+t.replace(/\n{2,}/g,"\n").slice(0,Number(process.env.TEXT)));}
  }catch(e){console.log(role+" ERROR "+String(e.message).slice(0,200));}
  await c.close();
 }
 await b.close();
})();
