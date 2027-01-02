// Page actions stand in the page head (owner, 28 December 2026: on the staff directory "New department", "New position" and the form
// that adds a person stood under the list). AGENTS.md section 6: page actions never repeat the sidebar; a page's create action is at the
// top, right of the title, filled; the others are outlined. This test reads the sources: it fails when an action goes back under a list.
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

test("the HR frame has one place for page actions, in the page head before the screen",()=>{
 const ui=read("components/hr/ui.tsx");
 assert.match(ui,/export function HrHeadActions\(\{children\}:\{children:ReactNode\}\)\{\n const \{headSlot\}=useHr\(\);\n return headSlot\?createPortal\(children,headSlot\):null;\n\}/);
 // drawn head: the slot is the `acts` of DwHead (div.cx-acts in div.cx-head); plain head: a .button-row beside the title
 before(ui,'acts={<span ref={setHeadSlot} data-head-actions=""',"{children}","drawn HR head");
 const plain=ui.slice(ui.indexOf("<section className={styles.page}"));
 before(plain,'<div className="button-row" ref={setHeadSlot} data-head-actions=""/>',"{children}","plain HR head");
 assert.equal((ui.match(/value=\{\{lang,t,online,who,ask,caps,headSlot\}\}/g)??[]).length,2,"both frames give the slot to their screen");
 const dw=read("components/hr/dw/Dw.tsx");
 assert.match(dw,/<div className="cx-head"><div className="cx-title">[\s\S]{0,200}\{acts&&<div className="cx-acts">\{acts\}<\/div>\}<\/div>;/,"DwHead draws its actions inside the head");
});

test("staff directory: the three actions are in the page head, filled then outlined, and no form stands under the list",()=>{
 const dir=read("components/hr/Directory.tsx");
 before(dir,"<HrHeadActions>","<DwTable","staff directory");
 const head=dir.slice(dir.indexOf("<HrHeadActions>"),dir.indexOf("</HrHeadActions>"));
 for(const [key,tone,icon,form] of [["dir.onboard","primary","UserPlus","staff"],["dir.newDept","secondary","Building2","dept"],["dir.newPos","secondary","Briefcase","pos"]]){
  assert.ok(head.includes(`{mayManage&&<button type="button" className="button-${tone} b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("${form}");}}><${icon} aria-hidden="true"/><span>{t("${key}")}</span></button>}`),key);
  assert.ok(dir.includes(`<InFrontDialog open={form==="${form}"} onClose={()=>setForm(null)} title={t("${key}")} icon={${icon}} lang={lang} busy={busy}>`),key+" opens in front");
 }
 assert.equal((head.match(/button-primary/g)??[]).length,1,"one filled action in the head");
 assert.match(dir,/const mayManage=caps\.can\(M24\.staffManage\)!==false;/,"an action a job may not do is not offered");
 assert.doesNotMatch(dir,/<DwCard\b/,"no form card under the list");
 assert.doesNotMatch(dir,/cx-grid2/);
 // after the list: only the dialogs (closed until asked) and the list's own Export / Print row (styling section 7)
 const after=dir.slice(dir.indexOf("</section>",dir.indexOf("<DwTable")),dir.indexOf("function NotForThisJob"));
 assert.doesNotMatch(after.replace(/<InFrontDialog[\s\S]*?<\/InFrontDialog>/g,""),/<form|<button|ActionButton/);
});

test("roster page: new roster, shift template and cover are opened from the page head, not written under the lists",()=>{
 const src=read("components/hr/Roster.tsx");
 before(src,"<HrHeadActions>","<DwTable","roster");
 const head=src.slice(src.indexOf("<HrHeadActions>"),src.indexOf("</HrHeadActions>"));
 for(const [k,tone] of [["new","primary"],["addTemplate","secondary"],["coverage","secondary"]]){
  assert.ok(head.includes(`{makes&&<button type="button" className="button-${tone} b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("${k}");}}>`),k);
  assert.ok(src.includes(`<InFrontDialog open={makes&&form==="${k}"} onClose={()=>setForm(null)} title={t("ro.${k}")}`),k);
 }
 const cards=src.slice(src.indexOf('<div className="cx-grid2">'),src.indexOf("<InFrontDialog"));
 assert.doesNotMatch(cards,/<form/,"the list cards hold no form");
});

test("shared list templates: the create action is given to the page head, before the list",()=>{
 for(const [file,head,list,from] of [
  ["components/hr/people/ListPage.tsx","<DwHead title={pick(c.title,lang)} sub={pick(c.sub,lang)} icon={icon(c.icon)} acts={canCreate?","<DwTable"],
  ["components/hr/people/StaffRegister.tsx",'acts={canAdd?<><Btn kind="p"',"<DwTable","<DwHead title={t(\"Staff register\""],
  ["components/hr/pay/kit.tsx",'<DwHead id="pay-heading" title={title} sub={sub} icon={icon} acts={acts}/>',"<DwTable"],
  ["components/identity-and-access/admin-it/Register.tsx",'<Head icon={s.icon} title={name} sub={bi(s.sub,lang)} acts={acts} id="admin-it-h"/>','<table className="list-rows">'],
  ["components/support-clinics/register/Workspace.tsx","<Head title={pick(scr.n,lang)} sub={pick(scr.sub,lang)} ic={scr.icon} acts={<>{createBtn}",'<table className="list-rows">'],
  ["components/drawn-support/register/RegisterApp.tsx",'{create&&mayCreate&&<button type="button" className="button-primary b" onClick={()=>setDialog({kind:"create"})}>','<div className="cx-bar fil">'],
  ["components/programmes/drawn/Register.tsx",'{create&&<button type="button" className="button-primary b" onClick={()=>openCreate()}>','<table className="list-rows">',"// ---------- list ----------"],
 ]){
  let src=read(file);
  if(from){assert.ok(src.includes(from),file+": "+from);src=src.slice(src.indexOf(from));}
  before(src,head,list,file);
 }
 // the create button of these templates is the filled one
 assert.match(read("components/identity-and-access/admin-it/Register.tsx"),/<Btn primary label=\{lang==="fr"\?s\.create!\.fr:s\.create!\.en\} icon="plus"/);
 assert.match(read("components/support-clinics/register/Workspace.tsx"),/const createBtn=scr\.create&&!looks&&mayMake\?<Btn kind="p" ic="plus"/);
});

test("cards that offer one action give it in the card head or above the list, never under it",()=>{
 const pay=read("components/hr/pay/Catalogue.tsx");
 assert.match(pay,/<DwCard title=\{kind==="allowance"\?l\("Allowance types","Types"\):l\("Rates","Taux"\)\} extra=\{[^\n]*!noPropose\?<PayBtn label=/);
 const dec=read("components/hr/people/Decisions.tsx");
 assert.match(dec,/<DwCard title=\{t\("Decisions for a second person","Décisions pour une seconde personne"\)\} extra=\{[^\n]*<Btn label=\{t\("Propose a headcount","Proposer un effectif"\)\}/);
 const implants=read("components/surgery-and-theatre/CaseIncidentsImplants.tsx");
 const part=implants.slice(implants.indexOf("export function CaseImplants"));
 before(part,'pick(lang,"Add implant","Ajouter un implant")',"<Table caption={w(\"Implant\")}","implants of a case");
 const hosp=read("components/referrals/ReceivingHospitals.tsx");
 before(hosp,'onClick={()=>start("new")}','<table className="list-rows">',"receiving hospitals");
 const img=read("components/imaging-drawn/ImagingDrawnPages.tsx");
 const stock=img.slice(img.indexOf('<Head variant="imaging" icon={PAGE_ICON["contrast-and-consumables"]}'));
 before(stock,'label={["Add a stock item","Ajouter un article au stock"]}',"<Line>{t.movementNote}</Line>","imaging stock: in the head's actions");
});
