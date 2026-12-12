// Fresh demo sign-ins. Each card opens its registered work area and reads only its own permission answers.
const { fs, path, chromium, base, coverage, screens, login, now, errorName, serviceEvent } =
  require("../platform-audit-2026-12-09/scenarios/browser-common.cjs");
const { ask } = require("../platform-audit-2026-12-09/scenarios/account-questions.cjs");
const visits = [
  ["surgeon", "M14-S04"], ["anaesthetist", "M14-S04"],
  ["procurement", "M21-S03"], ["procurement-approver", "M21-S03"], ["buyer", "M21-S05"],
  ["hr-officer", "M24-S04"], ["hr-approver", "M24-S04"],
  ["payroll-officer", "M24-S06"], ["payroll-approver", "M24-S06"]
];
async function run() {
  const repeat = process.argv.includes("--hr-recheck");
  const file = path.join(__dirname, repeat ? "hr-repeat-workflow.json" : "installed-workflows.json");
  const result = { startedUTC: now(), site: base, rows: [] };
  const browser = await chromium.launch({channel:"chrome"});
  const save = () => fs.writeFileSync(file,JSON.stringify(result,null,2)+"\n");
  try {
    for (const [id, screen] of visits.filter(([id]) => !repeat || id === "hr-officer")) {
      const card = coverage.demoCards.find(x => x.id === id);
      const context = await browser.newContext({viewport:{width:1440,height:950}});
      const row = {card:id, screen, startedUTC:now(), serviceReads:[]};
      try {
        const page = await context.newPage();
        await login(page,card);
        row.atAssignedHome = new URL(page.url()).pathname === card.home;
        const area = new URL(screens.get(screen).navigationHrefToVerify, base);
        const link = page.locator("a[href]").filter({visible:true});
        const urls = await link.evaluateAll(links => links.map(a => new URL(a.href).pathname));
        const ix = urls.indexOf(area.pathname);
        const resps = new Set();
        const observe = r => {
          const u = new URL(r.url());
          if (u.origin !== base || r.request().method()!=="GET") return;
          const m = u.pathname.match(/^\/api\/(operations|hr|m14)(?:\/|$)/);
          if(m && !u.pathname.includes("/auth/") && !u.pathname.includes("capabilities")) {
            const event = serviceEvent(r);
            if(event) resps.add(event.operation+" "+r.status());
          }
        };
        page.on("response", observe);
        if(ix >= 0) {
          row.entry = "visible home link"; await link.nth(ix).click({timeout:6500});
        } else {
          row.entry = "registered workstation address"; await page.goto(area.href,{waitUntil:"domcontentloaded",timeout:20000});
        }
        await page.waitForURL(u=>u.origin===base&&u.pathname===area.pathname,{timeout:10000}).catch(()=>{});
        row.registeredAddress=area.pathname;row.atTask=new URL(page.url()).pathname===area.pathname;
        await page.waitForLoadState("networkidle",{timeout:5500}).catch(()=>{});
        const panel=page.locator("main:visible").last();
        row.mainVisible=await panel.isVisible();
        row.namedActionControls={};
        for(const label of ["Record anaesthesia entry","Approve","Reject","Submit","Refresh","Request leave","Prepare payroll","Approve payroll"]) {
          const b=panel.getByRole("button",{name:label,exact:true}).filter({visible:true});
          if(await b.count()) row.namedActionControls[label]=await b.first().isEnabled()?"enabled":"disabled";
        }
        page.off("response",observe);row.serviceReads=[...resps].sort();
        if(screen.startsWith("M21")||screen.startsWith("M24")) {
          const svc=screen.startsWith("M21")?"operations":"hr";
          const rights=(await ask(page,card))[svc];
          const prefix=screen.startsWith("M21")?"m21:":"m24:";
          row.presentation={service:svc,statuses:rights.statuses};
          for (const key of ["granted","withheld","unknown"]) row.presentation[key]=rights[key].filter(x=>x.startsWith(prefix));
        }
      } catch(e) {row.error=errorName(e);}
      finally {await context.close();row.finishedUTC=now();result.rows.push(row);save();}
    }
  } finally {await browser.close();result.finishedUTC=now();save();}
}
run().catch(e=>{console.error(errorName(e));process.exitCode=1;});
