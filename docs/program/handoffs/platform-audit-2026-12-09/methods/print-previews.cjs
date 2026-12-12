// Check the registered blank template preview, watermark, inputs and PDF header without retaining a document.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core');
const base='https://medicuria.hospital:13443', catalogue='apps/web/app/ui/printables';
const hospitalDocs=process.argv.includes('--documents');
const docs=hospitalDocs?require(path.resolve('registers/hospital-document-template-catalog-v1.json')).templates:
  fs.readdirSync(catalogue).filter(f=>/^catalog-[a-z]+\.json$/.test(f)).flatMap(f=>JSON.parse(fs.readFileSync(path.join(catalogue,f))));
const destination=path.join(__dirname,hospitalDocs?'../evidence/document-previews.json':'../evidence/print-previews.json');
const retry=process.argv.includes('--retry-blank');
const out=retry?JSON.parse(fs.readFileSync(destination)):{catalogue:docs.length,started:new Date().toISOString(),rows:[]};
function save(){fs.writeFileSync(destination,JSON.stringify(out,null,2)+'\n');}
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  try{
    const ctx=await b.newContext(),page=await ctx.newPage();
    await page.goto(base+'/login',{waitUntil:'networkidle'});
    await page.locator('input[type=search]').fill('document-author');
    await page.locator('[data-demo-role="document-author"]').click();
    await page.waitForURL(u=>u.origin===base&&u.pathname.startsWith('/workforce/'));
    await ctx.route('**/*',r=>['GET','HEAD','OPTIONS'].includes(r.request().method())?r.continue():r.abort());
    for(const doc of docs){
      const old=out.rows.find(item=>item.id===doc.id);
      if(retry&&old?.blankSelected)continue;
      const row={id:doc.id,module:doc.module};
      try{
        const url=(hospitalDocs?'/documents/':'/ui/printables/')+encodeURIComponent(doc.id);
        const res=await page.goto(base+url,{waitUntil:'domcontentloaded',timeout:15000});
        row.http=res.status();row.route=new URL(page.url()).pathname===url;
        const sheet=page.locator(hospitalDocs?'main[data-template-id]':'.syn-doc-sheet').first();
        if(row.route&&row.http===200)await sheet.waitFor({timeout:2200}).catch(()=>{});
        row.sheet=(await sheet.count())>0;
        if(row.sheet&&hospitalDocs){
          row.identity=(await sheet.getAttribute('data-template-id'))===doc.id;
          const toggle=page.locator('[data-doc-sample-toggle]').first();
          if(await toggle.count()){
            if(retry)await page.waitForTimeout(800);
            if(await toggle.getAttribute('aria-pressed')==='true')await toggle.click({timeout:1800});
            if(retry){
              await page.waitForFunction(()=>document.querySelector('[data-doc-sample-toggle]')?.getAttribute('aria-pressed')==='false',null,{timeout:900}).catch(()=>{});
              if(await toggle.getAttribute('aria-pressed')==='true')await toggle.click({timeout:1800});
              await page.waitForTimeout(120);
            }
            row.blankSelected=await toggle.getAttribute('aria-pressed')==='false';
          }
        }else if(row.sheet){
          row.identity=(await page.locator('.syn-doc-view').first().getAttribute('data-print-code'))===doc.id;
          const badge=await page.locator('.syn-doc-status-badge').allTextContents();
          row.sample=badge.some(t=>t.includes('SAMPLE')&&t.includes('NOT VALID'));
          row.noInputs=(await page.locator('.syn-doc-sheet input, .syn-doc-sheet textarea').count())===0;
          if(row.sample&&row.noInputs&&row.identity){
            await page.emulateMedia({media:'print'});
            const pdf=await page.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});
            row.blankPdf=pdf.length>=3500&&pdf.subarray(0,4).toString()==='%PDF';
            row.digest=createHash('sha256').update(pdf).digest('hex');
            await page.emulateMedia({media:'screen'});
          }
        }
      }catch(e){row.error=e.name;}
      if(old){row.initialBlankSelected=old.blankSelected;out.rows[out.rows.indexOf(old)]=row;}else{out.rows.push(row);}
      if(out.rows.length%15===0)save();
    }
  }finally{await b.close();out.finished=new Date().toISOString();save();}
})().catch(e=>{console.error(e.name);process.exitCode=1;});
