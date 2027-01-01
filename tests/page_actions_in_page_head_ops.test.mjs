// Page actions stand in the page head (owner, 28 December 2026): on the working pages of the offices (stores and purchasing, access, privacy, audit,
// connections, devices, backups) the create form no longer stands beside or under the list. Its button is at the top, filled, with an icon and
// words; the form opens in front of the list, closes once the service confirmed the save, and shows a refusal inside. This test reads the sources.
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
/** What stands on the page once every form that opens in front is taken away. */
const onPage=src=>src.replace(/<InFrontDialog[\s\S]*?<\/InFrontDialog>/g,"").replace(/<InFrontDisclosure[\s\S]*?<\/InFrontDisclosure>/g,"").replace(/<PanelAction label[\s\S]*?<\/PanelAction>/g,"").replace(/<Front label[\s\S]*?<\/Front>/g,"");

test("operations workbench: 'Create a record' is in the page head and its form opens in front of the list",()=>{
 const src=read("components/OperationsWorkbench.tsx");
 const toolbar=src.slice(src.indexOf("<div className={styles.opsToolbar}>"),src.indexOf('{state==="loading"&&'));
 assert.ok(toolbar.includes('{state==="authorized"&&canCreate&&caps.can(createPermission)!==false&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" disabled={busy} onClick={()=>setCreating(true)}><Plus aria-hidden="true"/>{t("wb.createTitle")}</button>}'),"the filled button of the head, only for a job that may create");
 before(src,'data-open-create=""',"<ul className={styles.opsRecords}>","operations workbench");
 assert.ok(src.includes('<InFrontDialog open={canCreate&&creating} onClose={()=>setCreating(false)} title={t("wb.createTitle")} icon={Plus} lang={lang} busy={busy} dirty={false}>'));
 // the form keeps its hooks, inside the dialog
 const dialog=src.slice(src.indexOf("<InFrontDialog open={canCreate&&creating}"),src.indexOf("</InFrontDialog>",src.indexOf("<InFrontDialog open={canCreate&&creating}")));
 for(const hook of ['aria-labelledby="create-record-heading"','id="create-record-heading"',"void createRecord();",'data-create-retry=""','{creating&&notice&&<p role="alert"'])assert.ok(dialog.includes(hook),hook);
 assert.match(src,/setCreating\(false\);setNotice\(t\("wb\.created"\)\);/,"the dialog closes once the record is created");
 assert.doesNotMatch(src,/canCreate\?styles\.opsColumns/,"no second column for a form beside the list");
 // the list part of the page holds no form
 const list=src.slice(src.indexOf("<div className={styles.opsSingle}>"),src.indexOf("<InFrontDialog open={canCreate&&creating}"));
 assert.doesNotMatch(list,/<form/);
});

test("purchasing rules: propose and activate are buttons in the head of their panel, above the lists",()=>{
 const ext=read("components/ProcurementExtPanel.tsx");
 assert.match(ext,/export function PanelAction\(\{label,title,icon,tone="secondary",state,children\}/);
 assert.match(ext,/<InFrontDisclosure label=\{label\} title=\{title\?\?label\} icon=\{icon\} variant=\{tone\} lang=\{lang\} busy=\{state\.busy\} closeSignal=\{state\.saved\}>\n  <FormError message=\{state\.error\}\/>\{children\}/);
 assert.match(ext,/try\{await operation\(\);setNotice\(done\);setSaved\(n=>n\+1\);\}/,"a confirmed save closes the form");
 const src=read("components/ProcurementGovernancePanel.tsx");
 for(const [fn,heading] of [["function PolicySection(",'<h5 id="m21-policy-heading">'],["function CodeSetSection(",'<h5 id="m21-codes-heading">']]){
  const body=src.slice(src.indexOf(fn),src.indexOf("\n}\n",src.indexOf(fn)));
  before(body,heading,'<div className="button-row" data-head-actions="">',fn);
  before(body,'<div className="button-row" data-head-actions="">',"<Table rows=",fn);
  assert.equal((body.match(/<PanelAction label=/g)??[]).length,2,fn+" propose and activate");
  assert.doesNotMatch(onPage(body),/<form/,fn+" no form on the page");
 }
});

test("access administration: the page's create action is in the page head of the shared frame",()=>{
 const frame=read("components/identity-and-access/AccessFrame.tsx");
 assert.match(frame,/acts=\{<>\{state==="ready"&&acts\}<OutsideShell>/,"the frame draws a screen's actions in the page head");
 const grants=read("components/identity-and-access/GrantAdminWorkbench.tsx");
 assert.ok(grants.includes('acts={screen==="M33-S03"?<button type="button" className="button-primary b" aria-haspopup="dialog" data-open-create="" onClick={()=>{setFormError("");setAsking(true);}}><Plus aria-hidden="true"/><span>{t.newRequest}</span></button>:undefined}>'));
 assert.ok(grants.includes("<InFrontDialog open={asking} onClose={()=>setAsking(false)} title={t.newRequest} icon={Plus} lang={lang} busy={busy}>"));
 assert.match(grants,/setAsking\(false\);setNotice\(\{ok:true,text:t\.ok\}\);/);
 assert.doesNotMatch(grants,/<Panel title=\{t\.newRequest\}>/);
 assert.doesNotMatch(onPage(grants),/<form/);
 const screens=read("components/identity-and-access/ScreensWorkbench.tsx");
 assert.match(screens,/const headAction=screen==="M33-S02"\?\{form:"open" as const,label:t\.open,icon:UserPlus\}:screen==="M33-S04"\?\{form:"priv" as const,label:t\.requestPriv,icon:Plus\}\n  :screen==="M33-S07"\?\{form:"bg" as const,label:t\.bgRequest,icon:ShieldAlert\}:null;/);
 assert.ok(screens.includes('acts={headAction&&<button type="button" className="button-primary b" aria-haspopup="dialog" data-open-create="" onClick={()=>{setFormError("");setForm(headAction.form);}}><headAction.icon aria-hidden="true"/><span>{headAction.label}</span></button>}>'));
 for(const [form,title] of [["open","t.open"],["priv","t.requestPriv"],["bg","t.bgRequest"]]){
  assert.ok(screens.includes(`<InFrontDialog open={form==="${form}"} onClose={closeForm} title={${title}}`),form);
  assert.doesNotMatch(screens,new RegExp("<Panel title=\\{"+title.replace(".","\\.")+"\\}>"));
 }
 assert.equal((screens.match(/setForm\(null\);\}\)/g)??[]).length,3,"each form closes once saved");
 assert.match(screens,/<WithInFrontConfirm>\{inFront=><form className="form-stack" noValidate onSubmit=\{e=>\{e\.preventDefault\(\);void submitBg\(inFront\?\?ask\);\}\}>/,"emergency access is still confirmed, in the same window");
 assert.doesNotMatch(onPage(screens),/<form/);
});

test("audit: export, legal hold and retention review open from the page head",()=>{
 const src=read("components/audit/AuditWorkbench.tsx");
 const head=src.slice(src.indexOf("<div className={styles.head}>"),src.indexOf("<p className={styles.note}"));
 for(const [front,tone,screen] of [["export","primary","M34-S04"],["hold","primary","M34-S05"],["retention","secondary","M34-S05"]]){
  assert.match(head,new RegExp(`\\{screen==="${screen}"&&<button type="button" className="button-${tone}" aria-haspopup="dialog"[^>]*onClick=\\{\\(\\)=>\\{setNotice\\(null\\);setFront\\("${front}"\\);\\}\\}>`),front);
  assert.ok(src.includes(`<InFrontDialog open={front==="${front}"} onClose={()=>setFront(null)}`),front);
  assert.ok(src.includes(`{front==="${front}"&&notice?.kind==="err"&&<FormError message={notice.text}/>}`),front+": the refusal is shown inside");
 }
 assert.match(src,/await refresh\(\);setFront\(null\);setNotice\(\{kind:"ok",text:t\.success\}\);/);
 for(const title of ["t.export","t.placeHold","t.retention"])assert.doesNotMatch(src,new RegExp("<Panel title=\\{"+title.replace(".","\\.")+"\\}"));
 // what is left on the page: the search of one patient's history only
 assert.equal((onPage(src).match(/<form/g)??[]).length,1);
});

test("privacy: a new directive, a disclosure request and a new case open from the page head; the registers from the head of their panel",()=>{
 const src=read("components/privacy/PrivacyWorkbench.tsx");
 const head=src.slice(src.indexOf("<div className={styles.head}>",src.indexOf("const govern=")),src.indexOf("<p className={styles.note}",src.indexOf("const govern=")));
 for(const front of ["directive","disclosure","case"]){
  assert.match(head,new RegExp(`<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick=\\{\\(\\)=>\\{setNotice\\(null\\);setFront\\("${front}"\\);\\}\\}>`),front);
  assert.ok(src.includes(`<InFrontDialog open={front==="${front}"} onClose={()=>setFront(null)}`),front);
 }
 assert.ok(src.includes('{(status==="ready"||formOnly)&&screen==="M32-S02"&&<InFrontDialog open={front==="directive"}'),"a job that may only record a directive still gets the form");
 assert.match(src,/\{setForm\(blank\);setTried\(false\);setFront\(null\);\}/);
 assert.doesNotMatch(onPage(src),/<form/);
 const gov=read("components/privacy/GovernancePanels.tsx");
 for(const [fn,label] of [["RetentionPolicies","t.policyNew"],["LegalHolds","t.holdNew"],["ErasureRequests","t.erasureNew"]]){
  const body=gov.slice(gov.indexOf("export function "+fn+"("),gov.indexOf("\n}\n",gov.indexOf("export function "+fn+"(")));
  before(body,`<InFrontDisclosure label={${label}} title={${label}} icon={Plus} variant="primary" lang={lang} busy={action.busy} closeSignal={action.saved}>`,"<WorklistTable",fn);
  before(body,'action={<div className="button-row" data-head-actions="">',"<div className={styles.stack}>",fn+": in the head of the panel");
  // after the list: no create form (a step on one chosen request may stay with its row)
  const after=onPage(body).slice(onPage(body).indexOf("<Pager"));
  assert.doesNotMatch(after,/void submit\(\)/,fn);
 }
 assert.match(gov,/setNotice\(\{kind:"ok",text:gov\[lang\]\.accepted\}\);setSaved\(n=>n\+1\);/);
 const marked=read("components/restricted-records/RestrictedRecords.tsx");
 before(marked,'<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>{setNotice(null);setAdding(true);}}><LockKeyhole aria-hidden="true"/>{t.add}</button>',"<WorklistTable caption={t.title}","restricted records");
 assert.ok(marked.includes("<InFrontDialog open={adding} onClose={()=>setAdding(false)} title={t.add} icon={LockKeyhole} lang={lang} busy={busy}>"));
 assert.doesNotMatch(marked,/<Panel title=\{t\.add\}>/);
 assert.doesNotMatch(onPage(marked),/<form/);
});

test("connections: the create form and the message types open from the head",()=>{
 const src=read("components/integrations/IntegrationWorkbench.tsx");
 const head=src.slice(src.indexOf("<div className={styles.toolbar}>"),src.indexOf('{state==="loading"&&'));
 assert.match(head,/\{state==="ready"&&screen!=="M35-S04"&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick=\{\(\)=>\{setNotice\(""\);setSaved\(""\);setCreating\(true\);\}\}>/);
 assert.ok(src.includes('<InFrontDialog open={creating} onClose={()=>setCreating(false)} title={formTitle}'));
 assert.match(src,/setFields\(f=>\(\{\.\.\.initial,partnerType:f\.partnerType\}\)\);setCreating\(false\);/);
 assert.doesNotMatch(onPage(src),/<form/);
 const reg=read("components/integrations/RegistryPanel.tsx");
 before(reg,'data-open-create="" onClick={()=>{setNotice("");setSaved("");setFront("type");}}><Plus aria-hidden="true"/>{t.newType}</button>',"<WorklistTable caption={t.registry}","message types");
 before(reg,'onClick={()=>{setNotice("");setSaved("");setFront("delivery");}}><CalendarClock aria-hidden="true"/>{t.delivery}</button>',"<WorklistTable caption={t.schedules}","planned sendings");
 assert.match(reg,/setFront\(null\);setSaved\(/);
 assert.doesNotMatch(onPage(reg),/<form/);
});

test("devices and gateways: every create or propose form opens from the head of its list",()=>{
 const src=read("components/devices-and-gateways/M36Workbench.tsx");
 assert.match(src,/function Front\(\{label,icon,r,lang,primary,children\}/);
 assert.match(src,/<InFrontDisclosure label=\{label\} title=\{label\} icon=\{icon\} variant=\{primary\?"primary":"secondary"\} lang=\{lang\} busy=\{r\.busy\} closeSignal=\{r\.saved\}>\n  \{r\.failed&&r\.feedback\}\{children\}/);
 for(const [label,list] of [["t.proposeModel","caption={t.models}"],["t.enrol","caption={t.models}"],["t.assocNew","caption={t.association}"],["t.proposeKey","caption={t.keys}"],["t.register","caption={t.gateways}"],["t.proposePolicy","caption={t.policy}"]]){
  const at=src.indexOf(`<Front label={${label}}`);
  assert.ok(at>=0,label);
  assert.ok(src.indexOf(list,at)>at,label+" stands before its list");
  assert.match(src.slice(src.lastIndexOf("<Panel ",at),at),/action=\{/,label+" is in the head of its panel");
 }
 assert.doesNotMatch(onPage(src),/<form/,"no form stands on the page");
 // the drawn page's "Enrol a device" still finds its form
 assert.match(src,/data-older-form="create">\{models\.state==="ready"&&<Front label=\{t\.enrol\}/);
});

test("backup policies: the new policy opens from the head of the list",()=>{
 const src=read("components/reliability/Posture.tsx");
 before(src,'<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setFail(null);setMaking(true);}}><Plus aria-hidden="true"/>{t("po.create")}</button>',"<table className={styles.table}>","backup policies");
 assert.ok(src.includes('<InFrontDialog open={making} onClose={()=>setMaking(false)} title={t("po.create")}'));
 assert.match(src,/if\(r\.ok\)\{setMsg\(done\);setMaking\(false\);reloadAll\(\);\}/);
 for(const id of ["po-b","po-rpo","po-rto","po-age","po-dr"])assert.ok(src.includes(`id="${id}"`),id);
 assert.doesNotMatch(src,/aria-labelledby="pc-h"/,"no create section under the list");
});

test("a drawn page's create button presses the head button of a working page whose form opens in front",()=>{
 const older=read("components/identity-and-access/admin-it/OlderForms.tsx");
 assert.match(older,/const opener=box\?\.querySelector<HTMLElement>\("\[data-open-create\]"\)\?\?\(visible\?null:box\?\.querySelector<HTMLElement>\('button\.button-primary\[aria-haspopup="dialog"\]'\)\);\n if\(opener\)\{opener\.scrollIntoView\(\{block:"nearest"\}\);opener\.click\(\);return;\}/);
 assert.match(older,/onPage=\(f:HTMLElement\)=>!f\.closest\("dialog:not\(\[open\]\)"\)/,"a form in a closed window is not a form on the page");
});
