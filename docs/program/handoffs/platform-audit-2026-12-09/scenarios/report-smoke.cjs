const {chromium,folder,path,write,now}=require('./browser-common.cjs');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 const p=await b.newPage(),errors=[],row={started:now()};
 p.on('pageerror',e=>errors.push(e.name));
 try{
  await p.goto(pathToFileURL(path.join(folder,'workflow-audit.html')).href);
  assert.match(await p.locator('#count').innerText(),/1,518/);row.allCases=true;
  await p.locator('#next').click();assert.match(await p.locator('#pager').innerText(),/Page 2/);row.pagination=true;
  await p.locator('#search').fill('W07-T01');assert.equal(await p.locator('.record').count(),1);
  await p.locator('.record>summary').click();await p.getByText('Expected.',{exact:true}).waitFor();
  assert.match(await p.locator('.inner').innerText(),/invoice/i);row.caseDetail=true;
  await p.locator('#search').fill('');await p.locator('#status').selectOption('FAILED');
  assert.ok(await p.locator('.record > summary > .FAILED').count()>=2);row.failureFilter=true;
  await p.locator('#acct').click();assert.ok(!await p.locator('#status').isVisible());
  await p.locator('#search').fill('cashier');assert.ok(await p.locator('.record').count()>=1);
  await p.locator('.record>summary').first().click();await p.getByText('Task visits.',{exact:true}).waitFor();
  await p.getByText('Look up a configured permission',{exact:true}).first().click();
  const service=p.getByLabel('Permission source').first(),cap=p.getByLabel('Capability',{exact:true}).first();
  await service.selectOption('operations');await cap.selectOption('m19:refund_request');await p.getByText('Listed in this service audience grant.',{exact:true}).first().waitFor();
  await service.selectOption('Clinical roster');await p.getByText('No clinical roster entry for this synthetic identity.',{exact:true}).first().waitFor();row.grantLookup=true;
  await p.goto(pathToFileURL(path.join(folder,'workflow-audit.html')).href+'#card=ward-clerk');
  await p.locator('.record[open] > summary strong').filter({hasText:'ward-clerk'}).waitFor();
  await p.goto(pathToFileURL(path.join(folder,'workflow-audit.html')).href+'#case=M04-S01-T01');
  await p.locator('.record[open] > summary strong').filter({hasText:'M04-S01-T01'}).waitFor();row.directLinks=true;
  assert.equal(errors.length,0);Object.assign(row,{accountDetail:true,scriptErrors:0,finished:now()});write('report-smoke.json',row);
 }finally{await b.close();}
})().catch(e=>{console.error(e.name,String(e.message).slice(0,350));process.exitCode=1;});
