const {fs,path,chromium,folder,base,coverage,screens,write,now,login,errorName,serviceEvent,counts}=require('./browser-common.cjs');
const output='named-browser.json';
const result={started:now(),origin:base,rows:[]};
async function check(browser,key,cardId,procedure){
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});
  const p=await ctx.newPage();p.setDefaultTimeout(14000);p.setDefaultNavigationTimeout(25000);
  const row={key,card:cardId,started:now(),observed:{}};let events=[];
  try{
    await login(p,coverage.demoCards.find(c=>c.id===cardId));
    p.on('response',res=>{const e=serviceEvent(res);if(e)events.push(e);});
    await procedure(p,ctx,row.observed);row.finishedProcedure=true;
  }catch(e){row.blocker=errorName(e);}
  finally{row.serviceResponses=counts(events);row.finished=now();result.rows.push(row);write(output,result);await ctx.close();}
}
const address=(id)=>base+screens.get(id).navigationHrefToVerify;
async function settings(p,ctx,o){
  await p.goto(address('G-S06'));
  const g=p.locator('[data-real-screen-id="G-S06"] form');
  const select=key=>g.locator('select').filter({has:p.locator('option[value="'+key+'"]')});
  o.fieldGroups=await g.locator('select').count();
  o.browserScope=await p.getByText('These preferences are saved in this browser.',{exact:true}).isVisible();
  o.timePreview=await g.getByText('Time display preview',{exact:true}).isVisible();
  o.motionAndContrast=await select('reduced').isVisible()&&await select('high').isVisible();
  await select('compact').selectOption('compact');await select('fr').selectOption('fr');
  const save=g.getByRole('button',{name:'Enregistrer les préférences',exact:true});
  await save.focus();o.saveKeyboardFocused=await save.evaluate(n=>n===document.activeElement);await p.keyboard.press('Enter');
  await g.getByText('Préférences enregistrées.',{exact:true}).waitFor();o.saveReceipt=true;
  await p.reload();
  const f=p.locator('form').filter({has:p.getByRole('button',{name:'Enregistrer les préférences',exact:true})});
  await f.waitFor();o.persisted=await p.evaluate(()=>document.documentElement.dataset.medicuriaDensity==='compact'&&document.documentElement.lang==='fr');
  await f.getByRole('button',{name:'Rétablir les valeurs par défaut',exact:true}).click();
  o.reset=await p.evaluate(()=>document.documentElement.dataset.medicuriaDensity==='comfortable'&&document.documentElement.lang==='en');
}
async function settingsException(p,ctx,o){
  // Simulate browser refusal of the optional display preference only, while preserving actual sign-in.
  await ctx.addInitScript(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='medicuria.ui.preferences.v1')throw new DOMException('Storage unavailable','QuotaExceededError');return original.call(this,k,v);};});
  await p.goto(address('G-S06'));
  const f=p.locator('form').filter({has:p.getByRole('button',{name:'Save preferences',exact:true})});
  o.initialTheme=await f.locator('select').filter({has:p.locator('option[value=dark]')}).inputValue();
  await f.getByRole('button',{name:'Save preferences',exact:true}).click();
  o.sessionOnly=await f.getByText('This browser did not keep the preferences. They apply until you close the page.',{exact:true}).isVisible();
  const theme=f.locator('select').filter({has:p.locator('option[value=dark]')});o.darkChoiceEnabled=await theme.locator('option[value=dark]').isEnabled();
  if(o.darkChoiceEnabled){await theme.selectOption('dark');await f.getByRole('button',{name:'Save preferences',exact:true}).click();}
  o.darkApplied=await p.evaluate(()=>document.documentElement.dataset.medicuriaTheme==='dark');
  await p.reload();await theme.waitFor();o.defaultsAfterReload=await theme.inputValue()==='light';
}
async function help(p,ctx,o){
  await p.goto(address('G-S11'));const section=p.locator('[data-real-screen-id="G-S11"]');
  const input=section.locator('input').first();await input.fill('helpdesk');
  o.supportTopic=await section.getByText('Help desk and access requests',{exact:true}).isVisible();
  o.actualInstructions=await section.getByText(/Contact the hospital IT help desk/).isVisible();
  o.supportTicketSubmit=await section.getByRole('button',{name:/submit|send ticket/i}).count();
  await input.fill('syntheticnonexistenthelpterm');o.noMatch=await section.getByText(/No help topic matches/).isVisible();
}
async function safeReturn(p,ctx,o){
  await p.goto(address('G-S12'));
  const section=p.locator('[data-real-screen-id="G-S12"]');
  o.explained=await section.getByText(/does not exist or is no longer available/).isVisible();
  const helpPath=new URL(address('G-S11')).pathname;
  o.helpLink=await p.getByRole('link').evaluateAll((links,to)=>links.some(l=>new URL(l.href).pathname===to&&l.getClientRects().length),helpPath);
  const go=section.getByRole('link',{name:'Go to my work'});await go.click();
  await p.waitForURL(u=>u.origin===base&&/^\/workforce(\/|$)/.test(u.pathname)&&u.pathname!==new URL(address('G-S12')).pathname);
  o.returnedToWork=true;
}
async function registry(p,ctx,o){
  await p.goto(address('M01-S01'));
  const field=p.locator('#m01-q');await field.fill('Synthetic');
  const read=p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/registry/proxy/search')&&r.request().method()==='POST');read.catch(()=>{});
  await field.press('Enter');const r=await read;o.searchStatus=r.status();
  if(r.status()!==200)return;
  const link=p.getByRole('link',{name:/^Open record: Synthetic/i}).filter({visible:true}).first();await link.waitFor();
  const who=await link.getAttribute('aria-label'); const label=who.slice('Open record: '.length);
  const detail=p.waitForResponse(res=>res.request().method()==='GET'&&new URL(res.url()).pathname.includes('/registry/proxy/read/')&&res.status()===200);detail.catch(()=>{});
  await link.click();await p.waitForURL(u=>u.pathname===new URL(address('M01-S03')).pathname);o.profileOpened=true;
  const d=await detail;const body=await d.json();const data=body.data||body;o.sameSyntheticSubject=data.legalName===label;
  o.profileDisplaysSubject=await p.getByText(label,{exact:true}).first().isVisible();
}
async function knownRecord(p,ctx,o){
  await p.goto(address('M01-S03'));const option=p.locator('option').filter({hasText:/Synthetic/i});
  await option.first().waitFor({state:'attached',timeout:6000});
  const id=await option.first().getAttribute('value');
  if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id||''))return;
  o.visibleSyntheticSubject=true;
  await p.goto(address('M01-S01'));const field=p.locator('#m01-q');await field.fill(id);
  const matched=res=>res.request().method()==='GET'&&new URL(res.url()).pathname.endsWith('/registry/proxy/read/'+id);
  const read=p.waitForResponse(matched);read.catch(()=>{});await field.press('Enter');
  const r=await read;o.searchStatus=r.status();if(r.status()!==200)return;
  const link=p.getByRole('link',{name:/^Open record: Synthetic/i}).filter({visible:true}).first();
  await link.waitFor();const title=(await link.getAttribute('aria-label')).slice('Open record: '.length);
  const profile=p.waitForResponse(matched);profile.catch(()=>{});await link.click();
  await p.waitForURL(u=>u.pathname===new URL(address('M01-S03')).pathname);
  const hit=await profile;const d=await hit.json(),data=d.data||d;o.sameSyntheticSubject=data.patientId===id&&data.legalName===title;
  o.profileDisplaysSubject=await p.getByText(title,{exact:true}).first().isVisible();
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
  const all=[['preference-save','receptionist',settings],['preference-storage-unavailable','receptionist',settingsException],['help-search','receptionist',help],['retired-page-return','receptionist',safeReturn],['registry-search-open','receptionist',registry],['registry-known-subject','receptionist',knownRecord]];
  const keys=process.argv.slice(2);
  if(keys.length&&fs.existsSync(path.join(folder,output))){const old=JSON.parse(fs.readFileSync(path.join(folder,output)));result.rows=old.rows.filter(r=>!keys.includes(r.key));result.started=old.started;}
  for(const [key,card,run] of all)if(!keys.length||keys.includes(key))await check(b,key,card,run);
}finally{await b.close();result.finished=now();write(output,result);}})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
