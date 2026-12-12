// Use the existing sign-in path and the application's own permission presentation service.
const {chromium, coverage, path, folder, login, now, errorName, write}=require('../scenarios/browser-common.cjs');
const {ask}=require('../scenarios/account-questions.cjs');
const cards=['portal-admin','lab-specimen-receiver','gate-attendant','statistics-submitter',
  'hr-approver','nutrition-approver','mortuary-attendant','mortuary-intake','mortuary-custody','custody-receiver'];
const filename=path.join('..','evidence','rbac-own-permissions.json');
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  const out={started:now(),method:'Fresh normal sign-ins to the installed synthetic demo. Each identity requested its own displayed permissions.',rows:[]};
  try {
    for(const id of cards) {
      const context=await browser.newContext(), row={card:id,started:now()};
      try {
        const card=coverage.demoCards.find(x=>x.id===id);
        const page=await context.newPage();
        await login(page,card);
        row.signedIn=true;
        row.presentationRights=await ask(page,card);
      } catch(e){row.error=errorName(e);}
      finally{await context.close();row.finished=now();out.rows.push(row);write(filename,out);}
    }
  } finally {await browser.close();out.finished=now();write(filename,out);}
})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
