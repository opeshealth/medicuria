const {fs,path,chromium,folder,base,coverage,spec,screens,screenAt,read,write,now,login,errorName,serviceEvent,counts}=require('./browser-common.cjs');
const assignments={
 M01:'receptionist receptionist receptionist receptionist receptionist identity-verifier',
 M02:'scheduler scheduler scheduler waitlist-coordinator scheduling-supervisor',M03:'triage-nurse triage-nurse triage-nurse triage-nurse triage-nurse',
 M04:'ward-clerk doctor admission-approver ward-manager ward-manager doctor doctor',
 M05:'doctor doctor doctor doctor doctor',M06:'doctor nurse doctor doctor doctor',M07:'allergy-recorder allergy-recorder allergy-checker allergy-recorder allergy-checker',
 M08:'second-doctor second-doctor second-doctor prescription-authorizer second-doctor second-doctor prescription-authorizer',M09:'medication-nurse',M10:'care-planner care-plan-checker nurse nurse care-plan-checker',
 M11:'lab-orderer lab-orderer lab-technician lab-specimen-receiver lab-technician lab-technician lab-verifier doctor lab-verifier',
 M12:'imaging-orderer imaging-orderer radiographer radiographer radiologist radiologist radiologist-verifier',M13:'pharmacist pharmacy-technician pharmacist pharmacist pharmacist pharmacy-technician stock-approver',
 M14:'surgeon theatre-booker theatre-nurse anaesthetist surgeon theatre-receiver',M15:'blood-bank-officer blood-bank-reviewer blood-bank-officer blood-bank-technician transfusion-nurse transfusion-physician',
 M16:'referral-clerk referral-authorizer receiving-clinician receiving-clinician referral-authorizer',M17:'specialty-clinician',M18:'patient patient patient patient patient patient portal-support patient patient',
 M19:'cashier cashier billing-supervisor cashier cashier billing-approver billing-supervisor',M20:'insurance-clerk claims-officer claims-officer claims-adjudicator adjudication-checker claims-officer',
 M21:'procurement procurement procurement-approver buyer goods-receiver supplier-qualifier',M22:'stores stores-clerk stores-clerk stores-clerk stores-approver',
 M23:'asset-officer asset-approver biomedical-technician biomedical-technician maintenance-approver',M24:'hr-officer hr-officer roster-reviewer hr-approver payroll-officer payroll-approver',
 M25:'dispatcher dispatcher dispatcher driver transport-supervisor',M26:'clinical-dietitian clinical-dietitian diet-checker meal-porter',
 M27:'mortuary-attendant mortuary-intake mortuary-custody mortuary-authorizer mortuary-handover',M28:'statistician statistician accountant statistician statistics-submitter',
 M29:'facility-admin facility-admin facility-admin facility-approver',M30:'content-author content-author content-author content-clinical-reviewer content-policy-reviewer',
 M31:'document-author document-author template-approver document-author doctor document-author',M32:'privacy-intake directive-maker directive-checker privacy-reviewer privacy-reviewer',
 M33:'access-approver',M34:'audit-clerk audit-clerk audit-clerk audit-reviewer audit-reviewer',M35:'integration-engineer integration-engineer integration-approver integration-operator integration-approver integration-approver',
 M36:'device-enrolment device-enrolment device-reviewer device-approver device-technician',M37:'notification-recipient notification-recipient notification-approver notification-composer',
 M38:'offline-clerk offline-clerk offline-checker offline-supervisor offline-clerk',M39:'fleet-operator fleet-operator fleet-approver fleet-operator fleet-operator',
 M40:'reliability-operator reliability-operator reliability-operator reliability-operator reliability-approver reliability-operator'
};
const readsOnly=process.argv.includes('--read-controls');
const file=readsOnly?'read-controls.json':'primary-controls.json';const out=fs.existsSync(path.join(folder,file))?read(path.join(folder,file)):{started:now(),origin:base,rows:[]};
const groups=new Map();
for(const sc of spec.screen_contracts){
  if(out.rows.some(x=>x.screen===sc.id&&x.sampled))continue;
  const list=(assignments[sc.module]||'receptionist').split(' ');let card=list[Number(sc.id.slice(-2))-1]||list[0];
  if(['G-S01','G-S02'].includes(sc.id))card='public';
  const key=card+(sc.id==='G-S07'?'/lock':'');
  if(!groups.has(key))groups.set(key,{card,items:[]});groups.get(key).items.push(sc);
}
async function run(browser,{card,items}){
  const ctx=await browser.newContext({viewport:{width:1440,height:950}}),p=await ctx.newPage();p.setDefaultTimeout(10000);
  try{
    if(card!=='public')await login(p,coverage.demoCards.find(c=>c.id===card));
    let events=[];p.on('response',res=>{const e=serviceEvent(res);if(e)events.push(e);});
    for(const sc of items){
      const text=sc.fields['Primary action'].split(' / ')[0].trim();
      const row={screen:sc.id,card,primary:text,started:now()};out.rows=out.rows.filter(r=>r.screen!==sc.id);out.rows.push(row);
      try{
        const u=new URL(screens.get(sc.id).navigationHrefToVerify,base);events=[];const resp=await p.goto(u.href,{waitUntil:'domcontentloaded'});
        await p.waitForTimeout(900);row.atTask=new URL(p.url()).pathname===u.pathname;row.documentStatus=resp?.status();
        const scope=p.locator('[data-real-screen-id="'+sc.id+'"],section[data-screen-id="'+sc.id+'"]').first();
        const work=await scope.isVisible()?scope:p.locator('main').last();
        const link=work.getByRole('link',{name:text,exact:true}).filter({visible:true}).first();
        const btn=work.getByRole('button',{name:text,exact:true}).filter({visible:true}).first();
        row.reads=counts(events);row.workArea=await work.isVisible();
        const el=await link.count()?link:await btn.count()?btn:null;
        row.exactControl=el?(el===link?'link':'button'):'not seen';
        if(readsOnly&&row.atTask&&row.workArea){
          const trusted=/^(Refresh( (list|status|worklist|queue|results|board|data|ward|occupancy))?|Reload( list)?|Search( patients|records|appointments|worklist|audit events|catalogue)?|Apply filters|Clear filters|Show (queue|worklist|recorded observations|history)|View (queue|worklist|history)|Load (worklist|encounter|queue)|Next page)$/i;
          const candidates=work.getByRole('button',{name:trusted}).filter({visible:true});
          const available=await candidates.count();row.readControls=available;
          for(let i=0;i<available;i++){
            const b=candidates.nth(i);if(!await b.isEnabled())continue;
            const label=(await b.getAttribute('aria-label')||await b.innerText()).trim();if(!trusted.test(label))continue;
            events=[];await b.click({timeout:4500});await p.waitForTimeout(900);
            row.readAction=label;row.actionResponses=counts(events);row.endedOnTask=new URL(p.url()).pathname===u.pathname;break;
          }
        }
        if(el){row.enabled=await el.isEnabled();
          const href=el===link?await link.getAttribute('href'):null;
          const target=href?new URL(href,u):null;
          // Only static navigation and known read-only operations. Commits are exercised with independent records and owner tests.
          const safeLink=target&&target.origin===base&&!target.search&&screenAt.has(target.pathname)&&!['G-S07'].includes(screenAt.get(target.pathname));
          const safeRead=el===btn&&['Refresh service status','Find help','Inspect measure breakdown','Inspect financial breakdown','Open worklist','Refresh'].includes(text);
          if(row.enabled&&(safeLink||safeRead)){
            events=[];await el.click();await p.waitForTimeout(850);row.clicked=true;
            row.destination=screenAt.get(new URL(p.url()).pathname)||null;row.observedReads=counts(events);
          }
        }
        row.sampled=true;
      }catch(e){row.blocker=errorName(e);}
      row.finished=now();write(file,out);
    }
  }catch(e){for(const sc of items)if(!out.rows.some(r=>r.screen===sc.id))out.rows.push({screen:sc.id,card,blocker:'sign-in '+errorName(e)});write(file,out);}
  finally{await ctx.close();}
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});const sets=[...groups.values()];let i=0;
  try{async function runner(){while(i<sets.length)await run(b,sets[i++]);}await Promise.all([runner(),runner()]);}
  finally{await b.close();out.finished=now();write(file,out);}
})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
