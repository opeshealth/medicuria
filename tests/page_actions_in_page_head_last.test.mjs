// Page actions stand in the page head (owner, 28 December 2026): the last five screens, whose forms were tied to a chosen row or to a guard of
// unsaved work. A form that makes something new opens from a button in the head of its list; a form that acts on one row opens from that row and
// names it; the guards (unsaved entry, lost answer, final step asked first) still hold with the form in front. This test reads the sources; the
// behaviour is proven in tests/m05_diagnosis_editor_persistence.browser.mjs and tests/e2e_wire_platform_browser.cjs.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// CI runs on Linux and the sources are CRLF on Windows: always read with plain line ends.
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const before=(src,first,second,why)=>{
 const a=src.indexOf(first),b=src.indexOf(second,Math.max(a,0));
 assert.ok(a>=0,why+": missing "+first);
 assert.ok(b>a,why+": "+first+" must come before "+second);
};
const dialogs=src=>src.match(/<InFrontDialog[\s\S]*?<\/InFrontDialog>/g)??[];
/** What stands on the page once every form that opens in front is taken away. */
const onPage=src=>src.replace(/<InFrontDialog[\s\S]*?<\/InFrontDialog>/g,"");
const count=(src,words)=>src.split(words).length-1;

test("diagnoses: 'Record a diagnosis' is in the head of the list, 'Correct' and 'Withdraw' are on the row, the editor opens in front",()=>{
 const src=read("components/diagnoses/DiagnosisWorkbench.tsx");
 assert.ok(src.includes('<HeadAction primary label={t.recordNew} icon={FilePlus2} hook="record-diagnosis" disabled={busy||!loaded||loadedFor!==currentScope} onClick={()=>openEditor("record",null)}/>'));
 before(src,'hook="record-diagnosis"',"<table className={styles.table}>","diagnoses");
 for(const [mode,label] of [["correct","t.correctRow"],["withdraw","t.withdrawRow"]])
  assert.match(src,new RegExp(`<button type="button" className=\\{act\\.secondary\\} disabled=\\{busy\\|\\|r\\.status!=="ACTIVE"\\} aria-haspopup="dialog" aria-label=\\{${label.replace(".","\\.")}\\+" "\\+r\\.code\\}[^\\n]*data-row-action="${mode}" onClick=\\{\\(\\)=>openEditor\\("${mode}",r\\)\\}>`),mode);
 assert.doesNotMatch(onPage(src),/<form|id="dg-(?!lang)/,"no form and no field of the editor stands on the page");
 const all=dialogs(src);assert.equal(all.length,1);
 assert.ok(all[0].startsWith('<InFrontDialog open={editing!==null} onClose={closeEditor} title={editorTitle}'));
 assert.match(all[0],/patient=\{\{name:patientName\(f\.patient\)\}\} lang=\{lang\} busy=\{busy\} dirty=\{dirty\}>/,"the dialog names the patient and asks before unsaved text is dropped");
 for(const id of ["dg-sys","dg-code","dg-disp","dg-cert","dg-role","dg-diff","dg-onset","dg-evi","dg-err"])assert.equal(count(all[0],`id="${id}"`),1,id);
 assert.ok(all[0].includes('{notice&&<p className={styles.notice} role="status">{notice}</p>}'),"a refusal is shown inside the dialog");
 assert.match(src,/const editorTitle=editing==="record"\|\|!sel\?t\.recordNew:\(editing==="correct"\?t\.correctTitle:t\.closeTitle\)\+": "\+sel\.code\+" · "\+sel\.display;/,"the row is named in the title");
 // The guards of unsaved work: only a difference from what the editor opened with counts; the page, the links, Back and reload still ask.
 assert.ok(src.includes("const dirty=(Object.keys(emptyFields) as (keyof typeof emptyFields)[]).some(k=>f[k]!==base[k]);"));
 assert.ok(src.includes("useUnsavedNavigation({dirty,pending:inFlight,lang});"));
 assert.match(src,/const changeScope=[^\n]*void discard\(\)\.then\(ok=>\{if\(!ok\|\|inFlight\.current\)return;clearPrivate\(\);/,"changing the patient still asks first");
 assert.match(src,/const clearPrivate=[^\n]*setBase\(emptyFields\);setEditor\(null\);\};/,"and nothing of the editor follows to another patient");
 assert.match(src,/const closeEditor=\(\)=>\{if\(inFlight\.current\)return;[^\n]*setF\(s=>\(\{\.\.\.s,\.\.\.emptyFields\}\)\);setBase\(emptyFields\);setEditor\(null\);\};/);
 assert.doesNotMatch(src.slice(src.indexOf("const closeEditor="),src.indexOf("\n",src.indexOf("const closeEditor="))),/retry\.current=null/,"a command whose answer was lost keeps its identity");
 assert.match(src,/retry\.current=null;setTried\(false\);setF\(s=>\(\{\.\.\.s,\.\.\.emptyFields\}\)\);setBase\(emptyFields\);setSel\(null\);setEditor\(null\);setLoaded\(false\);/,"the editor closes once the service confirmed the save");
 assert.ok(src.includes('void (inFront?inFront({title:t.markError,message:words,patientName:who,confirmLabel:t.markError,tone:"danger"})'),"a withdrawal is asked inside the open dialog");
 for(const lang of ["Record a diagnosis","Saisir un diagnostic","Save the correction","Enregistrer la correction"])assert.ok(src.includes('"'+lang+'"'),lang);
});

test("stores controls: every step form opens in front, from the head of its section or from the row it acts on",()=>{
 const src=read("components/StoresControlPanel.tsx");
 for(const [hook,form,list] of [["stores-lot","lot","<Table rows={expiry.data}"],["stores-reorder","reorder","<Table rows={reorder.data}"],["stores-transfer","transfer","<Table rows={returns.data}"],["stores-count","count","<Table rows={counts.data}"]]){
  assert.match(src,new RegExp(`<HeadAction (primary )?label=\\{t\\("stores\\.[A-Za-z]+"\\)\\} icon=\\{[A-Za-z]+\\} hook="${hook}" disabled=\\{busy\\|\\|!selectedItemId\\} onClick=\\{\\(\\)=>openFront\\("${form}"\\)\\}/>`),hook);
  before(src,`hook="${hook}"`,list,hook);
 }
 assert.equal(count(src,"<HeadAction primary "),3,"one filled button a screen: record a lot, record a transfer, capture a count");
 for(const [form,field] of [["dest","movementId"],["custody","rMovementId"],["disposition","dMovementId"],["adjust","countId"]]){
  assert.match(src,new RegExp(`aria-haspopup="dialog" data-row-action="${form}" disabled=\\{busy\\}\\s*onClick=\\{\\(\\)=>openFront\\("${form}",\\{field:"${field}",id:String\\(`),form+" starts from its row");
  assert.ok(src.includes(`<input type="hidden" name="${field}" value={val("${field}")}/>`),field+" keeps its name in the form");
 }
 const all=dialogs(src);assert.equal(all.length,8);
 for(const form of ["dest","custody","disposition","adjust"])assert.ok(all.some(d=>d.startsWith(`<InFrontDialog open={isFront("${form}")} onClose={closeFront} title={titled(`)),form+": the row is named in the title");
 for(const form of ["lot","reorder","transfer","count"])assert.ok(all.some(d=>d.startsWith(`<InFrontDialog open={isFront("${form}")&&!!selectedItemId} onClose={closeFront}`)&&d.includes("description={itemName}")),form+": the stock item is named");
 for(const d of all){assert.equal(count(d,"<form "),1);assert.ok(d.includes("<FormError message={error}/>"),"a refusal is shown inside");}
 for(const name of ["lot","expiryDate","supplierRef","reorderPoint","reorderQuantity","maxLevel","unitRef","toBin","quantity","referenceCode","rUnit","rCond","dOutcome","dRef","dNarrative","counted","reason","narrative"])
  assert.ok(all.some(d=>d.includes(`"${name}"`)),name);
 // On the page: the lists, and the one search box that finds an issue note by its reference.
 const page=onPage(src);
 assert.equal(count(page,"<form "),1);assert.match(page,/<form [^\n]*\n[^\n]*issue-notes[^\n]*\n\s*<FormSection legend=\{t\("stores\.stockIssueNote"\)\}>\{text\("issueRef"/);
 assert.ok(src.includes("try{await op();setNotice(ok);if(front){forget(front.form);setFront(null);}}catch(e)"),"a saved step closes its form and empties it");
 assert.ok(src.includes("const closeFront=()=>{if(front)forget(front.form);setFront(null);setError(\"\");};"));
 assert.ok(src.includes("{!front&&<FormError message={error}/>}"));
});

test("offline administration: contract and head open from their heads; session and replacement open from the device's row",()=>{
 const src=read("components/offline/OfflineAdmin.tsx");
 assert.ok(src.includes('<PanelHead actions={<HeadAction primary label={t("ad.createContract")} icon={FilePlus} hook="propose-contract" disabled={busy} onClick={()=>openFront("contract")}/>}><h3>{t("ad.contracts")}</h3></PanelHead>'));
 assert.ok(src.includes('<PanelHead actions={<HeadAction label={t("ad.publishHead")} icon={Upload} hook="register-head" disabled={busy} onClick={()=>openFront("head")}/>}>'));
 before(src,'hook="propose-contract"',"<table className={styles.table}>","offline contracts");
 for(const [form,label] of [["session","ad.session"],["replace","ad.replace"]])
  assert.ok(src.includes(`<ActionButton label={t("${label}")} icon={${form==="session"?"Clock":"Replace"}} tone="secondary" busy={busy} onClick={()=>openFront("${form}",d)}/>`),form);
 const all=dialogs(src);assert.equal(all.length,4);
 assert.ok(all[2].startsWith('<InFrontDialog open={front==="session"&&!!device} onClose={closeFront} title={t("ad.deviceLifecycle")+": "+(device?.label??"")}'));
 assert.ok(all[3].startsWith('<InFrontDialog open={front==="replace"&&!!device} onClose={closeFront} title={t("ad.replace")+": "+(device?.label??"")}'));
 const ids=[["ad-op","ad-rt","ad-dm","ad-ag","ad-al","ad-gt","ad-mg"],["ad-hr","ad-hk","ad-ho","ad-hh"],["ad-mn"],["ad-nk","ad-nu","ad-lb","ad-mn","ad-qu","ad-rs"]];
 all.forEach((d,i)=>{for(const id of ids[i])assert.ok(d.includes(`<input id="${id}"`),id);assert.ok(d.includes("<ActionError failure={fail}"),"a refusal is shown inside");});
 assert.doesNotMatch(onPage(src),/<input |<select /,"no input stands under a table");
 assert.ok(src.includes("if(r.ok){if(front)clear[front]();setFront(null);setMsg(done);reload();}else setFail(r);"),"a saved form closes and is emptied");
 const words=read("lib/offline/i18n.ts");for(const key of ["ad.session","ad.noDevices"])assert.equal(count(words,`"${key}":`),2,key+" in both languages");
});

test("feed sources: 'Register a source' opens the empty form; 'Correct' on a suspended row opens the same form filled, with its question",()=>{
 const src=read("components/analytics/FeedSources.tsx");
 assert.match(src,/<PanelHead actions=\{<HeadAction primary label=\{t\("fs\.registerHead"\)\} icon=\{Plus\} hook="register-source" disabled=\{busy\} onClick=\{\(\)=>\{setPending\(null\);setNote\(""\);setF\(EMPTY\);[^\n]*setRegistering\(true\);\}\}\/>\}>/);
 before(src,'hook="register-source"',"<table className={styles.table}>","feed sources");
 assert.ok(src.includes('{x.status==="SUSPENDED"&&<ActionButton icon={PenLine} label={t("fs.correctRow")} tone="secondary" busy={busy} onClick={()=>open("resubmit",x)}/>}'));
 const all=dialogs(src);assert.equal(all.length,1);
 assert.ok(all[0].startsWith('<InFrontDialog open={inFront} onClose={closeForm} title={correcting&&pending?t("fs.correct")+": "+pending.source.sourceKey:t("fs.registerHead")}'));
 assert.ok(all[0].includes("{correcting&&banner}"),"the question of a correction stands in the form");assert.ok(src.includes("{!correcting&&banner}"),"the other questions stay on the page");
 assert.match(src,/const banner=pending&&<div className=\{`\$\{styles\.banner\} \$\{styles\.bannerWarn\}`\}[^\n]*aria-labelledby="fs-cf"/);
 assert.ok(src.includes('<Field id="fs-note" label={t("fs.reason")}>'));
 assert.ok(all[0].includes('{input("sourceKey",t("fs.key"),48,correcting)}')&&all[0].includes('<select id="fs-domain"'),"the same fields, the key locked in a correction");
 assert.ok(all[0].includes('<ActionButton icon={Check} label={t("fs.resubmit")} busy={busy} reason={confirmWhy} onClick={confirm}/>'));
 assert.ok(all[0].includes('<ActionButton icon={Plus} label={t("fs.register")} busy={busy} reason={why}'));
 assert.ok(src.includes("if(r.ok){setPending(null);setRegistering(false);setNote(\"\");setF(EMPTY);setMsg(done);"),"the form closes once saved");
 // Left on the page under the list: only the settings of the import worker, which create nothing.
 assert.doesNotMatch(onPage(src),/input\("|id="fs-domain"/);
 const words=read("lib/analytics/i18n.ts");for(const key of ["fs.registerHead","fs.correctRow"])assert.equal(count(words,`"${key}":`),2,key+" in both languages");
});

test("one specialty episode: assessment, follow-up, link and closure open from the head of the episode; a lost answer is retried in the open form",()=>{
 const src=read("components/specialty/SpecialtyWorkbench.tsx");
 for(const [hook,form] of [["m17-record-assessment","assess"],["m17-schedule-followup","schedule"],["m17-link-record","link"],["m17-close-episode","close"]]){
  assert.match(src,new RegExp(`<HeadAction [^\\n]*hook="${hook}" disabled=\\{epLocked\\}[^\\n]*onClick=\\{\\(\\)=>openEp\\("${form}"\\)\\}/>`),hook);
  assert.ok(src.includes(`<InFrontDialog open={epOpen==="${form}"} onClose={closeEp} title={`),form);
 }
 assert.ok(src.includes("const epLocked=busy||!!pending;"));
 assert.ok(src.includes("{detail&&<PanelHead actions={epActions}><dl>"),"the actions stand in the head of the episode");
 const episode=src.slice(src.indexOf('{state==="ready"&&(screen==="M17-S03"||screen==="M17-S04")&&<div className={styles.panel}>'),src.indexOf("  </fieldset>"));
 assert.doesNotMatch(episode,/<form|<textarea/,"no form stands under the lists of the episode");
 const front=src.slice(src.indexOf("  </fieldset>"));
 assert.equal(dialogs(front).length,4);
 for(const d of dialogs(front)){
  assert.ok(d.includes("patient={epPatient}"),"each names the patient");assert.ok(d.includes("{epTop}"));
  assert.ok(d.includes("<fieldset disabled={busy||!!pending} className={styles.commandScope}>"),"a lost answer locks the form, as it locks the page");
 }
 // The retry of a lost answer: inside the open form, on the page otherwise; the same request is sent again, and the form closes when it is saved.
 assert.ok(src.includes("{pending&&!epOpen&&retryBanner}"));
 assert.ok(src.includes('const epTop=<>{pending&&!busy&&retryBanner}{notice&&<p className={styles.notice} role="alert">{notice}</p>}</>;'));
 assert.match(src,/const retryBanner=<div className=\{styles\.notice\} role="alert">[^\n]*onClick=\{\(\)=>void command\.retry\(\)\.then\(async r=>\{if\(r\.ok\)\{setEpForm\(null\);setF\(/);
 assert.ok(src.includes("await refresh();if(selected)await loadDetail(selected);setEpForm(null);setNotice(t.success);after?.();return r;"));
 assert.equal(count(src,"const ok=await (inFront??ask)({"),2,"closing and cancelling are asked inside the open form");
 assert.match(src,/useEffect\(\(\)=>\{if\(pending\)setCfgForm\(null\);\},\[pending\]\);/,"programme settings keep their own rule");
});
