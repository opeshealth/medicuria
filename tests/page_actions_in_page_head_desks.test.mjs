// Page actions stand in the page head (owner, 28 December 2026): "Invite…", "Add…", "Report…", "Record…" are buttons right of the title,
// the main one filled, and the form opens in front of the list. This test reads the sources of the portal desks, the transport exceptions,
// the equipment detail sections, the allergy list and the onboarding list: it fails when a form or an action goes back under a list.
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
const part=(src,from,to)=>{const a=src.indexOf(from),b=src.indexOf(to,a+1);assert.ok(a>=0&&b>a,"missing "+from+" … "+to);return src.slice(a,b);};

test("portal page: the head has one place for actions and gives it to the desks",()=>{
 const page=read("components/patient-portal/ProxyAccessWorkbench.tsx");
 assert.ok(page.includes('<Head icon="users" title={screenLabel("M18-S07",lang)} sub={t.intro} actions={<><span ref={setHeadSlot} data-head-actions="" style={{display:"contents"}}/>'),"the slot is the head's actions");
 assert.ok(page.includes("notice={message} headSlot={headSlot}/>"),"the desks get the slot");
 // family access: "Add a proxy" is the filled head action, only for whoever may act (the old form stood in <Steps of="M18">)
 assert.ok(page.includes('{section==="ACCESS"&&phase==="ready"&&!looks&&<button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setMessage(null);setAdding(true);}}><UserPlus aria-hidden="true"/><span>{t.newGrant}</span></button>}'));
 assert.ok(page.includes('<Steps of="M18"><InFrontDialog open={adding&&section==="ACCESS"} onClose={()=>setAdding(false)} title={t.newGrant} icon={UserPlus} size="wide" lang={lang} busy={busy}>'));
 assert.ok(page.includes('if(route==="proxy-grants"){setForm(blank);setAdding(false);}'),"the dialog closes when the access is saved");
 assert.doesNotMatch(page,/<Panel title=\{t\.newGrant\}>/,"no form panel under the list");
 for(const id of ['id="m18-subject"','label={t.proxy}','label={t.evidence}','label={t.from}','label={t.until}'])assert.ok(page.includes(id),id);
 const desk=read("components/patient-portal/PortalStaffDesk.tsx");
 assert.match(desk,/function DeskHeadActions\(\{slot,children\}:\{slot\?:HTMLElement\|null;children:ReactNode\}\)\{\n return slot\?createPortal\(children,slot\):null;\n\}/);
});

test("portal accounts: the invitation opens from the head, closes when sent and shows a refusal inside",()=>{
 const desk=read("components/patient-portal/PortalStaffDesk.tsx");
 const accounts=part(desk,"function AccountsDesk(","/* ---------- portal settings");
 before(accounts,'<Steps of="M18"><DeskHeadActions slot={s.headSlot}>',"<WorklistTable","portal accounts");
 assert.ok(accounts.includes('<button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setInviteError("");setInviteSeen(s.notice??null);setInviting(true);}}><UserPlus aria-hidden="true"/><span>{t.invite}</span></button>'));
 assert.ok(accounts.includes('<Steps of="M18"><InFrontDialog open={inviting} onClose={()=>setInviting(false)} title={t.invite} icon={UserPlus} lang={lang} busy={s.busy}>'));
 assert.ok(accounts.includes("{s.notice&&!s.notice.good&&s.notice!==inviteSeen&&<PanelNotice notice={s.notice}/>}"),"a new refusal is repeated in the dialog");
 assert.equal((accounts.match(/setInviting\(false\)/g)??[]).length,3,"closed by the person, after an invitation, after invite-and-open");
 assert.doesNotMatch(accounts,/<Panel title=\{t\.invite\}>/);
 assert.ok(accounts.includes('<PatientPicker id="m18-invite-patient"'),"the field keeps its id");
 // after the list: only panels that open in front
 const after=accounts.slice(accounts.indexOf("</Panel>",accounts.indexOf("<WorklistTable")));
 assert.doesNotMatch(after.replace(/<InFrontDialog[\s\S]*?<\/InFrontDialog>/g,"").replace(/<DetailPanel[\s\S]*?<\/DetailPanel>/g,""),/<form|<Button|<button/);
});

test("portal settings: 'Add an entry' is the head action and its form opens in front of the list",()=>{
 const desk=read("components/patient-portal/PortalStaffDesk.tsx");
 const settings=part(desk,"function SettingsDesk(","/** One care-team section");
 before(settings,'{list.phase==="ready"&&<DeskHeadActions slot={s.headSlot}>',"<WorklistTable","portal settings");
 assert.ok(settings.includes('<button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setError("");setAddSeen(s.notice??null);setAdding(true);}}><Plus aria-hidden="true"/><span>{t.addEntry}</span></button>'));
 assert.ok(settings.includes('<InFrontDialog open={adding&&list.phase==="ready"} onClose={()=>setAdding(false)} title={t.addEntry} description={t.kinds[kind]} icon={Plus} lang={lang} busy={s.busy}>'));
 assert.ok(settings.includes("if(await save(code,true,addIntent)){setEntry(\"\");setAdding(false);}"));
 const panel=part(settings,"<Panel title={t.settings}","</Panel>");
 assert.doesNotMatch(panel,/<form/,"the list panel holds no form");
});

test("transport exceptions: 'report' is in the head of the list; reporting and solving open in front",()=>{
 const src=read("components/transport/TransportActionsPanel.tsx");
 const exc=part(src,"function Exceptions(){","/** PA-13 / PA-15");
 before(exc,'<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>{setFormNotice(null);setRaising(true);}}><TriangleAlert aria-hidden="true"/>{L.raise}</button></div>',"<table","transport exceptions");
 assert.ok(exc.includes('<InFrontDialog open={raising} onClose={()=>setRaising(false)} title={L.raise} icon={TriangleAlert}'));
 assert.ok(exc.includes('<InFrontDialog open={target!==null} onClose={()=>setTarget(null)} title={L.resolve} icon={CircleCheck}'));
 assert.ok(exc.includes('setDetail("");setDelay("");setRaising(false);setNotice({kind:"ok",text:t("trans.recorded")});reload();'),"closes when recorded");
 assert.equal((exc.match(/setFormNotice\(\{kind:"error"/g)??[]).length,2,"a refusal is shown inside the open form");
 assert.equal((exc.match(/<Message notice=\{formNotice\}\/>/g)??[]).length,2);
 for(const id of ["m25-exc-trip","m25-exc-kind","m25-exc-delay","m25-exc-detail","m25-exc-filter","m25-exc-outcome","m25-exc-note"])assert.ok(exc.includes('id="'+id+'"'),id);
 // no form outside a dialog
 assert.doesNotMatch(exc.slice(exc.indexOf("return <section")).replace(/<InFrontDialog[\s\S]*?<\/InFrontDialog>/g,""),/<form/);
});

test("equipment: placing a hold and recording a part are section-head buttons; the forms open in front of their lists",()=>{
 const src=read("components/maintenance/AssetDetailScreens.tsx");
 assert.ok(src.includes('{action?<div className={styles.opsHeader}><div><h4 id={id}>{title}</h4></div>{action}</div>:<h4 id={id}>{title}</h4>}'),"a section draws its action in its head");
 const holds=part(src,"function Holds(","function AssetHistory(");
 before(holds,'action={<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>setPlaceOpen(true)}><ShieldAlert aria-hidden="true"/>{t("asset.placeSafetyHold")}</button>}',"<ul>","holds");
 assert.ok(holds.includes('<InFrontDialog open={placeOpen} onClose={()=>setPlaceOpen(false)} title={t("asset.placeSafetyHold")}'));
 assert.ok(holds.includes('setPlace({kind:"",reasonCode:"",noticeRef:""});setPlaceOpen(false);'));
 assert.ok(holds.includes('<Live notice={placeOpen?placing.notice:""}/>')&&holds.includes('<Live notice={placeOpen?"":placing.notice}/>'),"refusal inside, result on the page");
 const work=part(src,"export function MaintenanceExecution(","export function AssetDisposition(");
 const parts=part(work,'<Section id="m23x-parts"','<Section id="m23x-calib"');
 before(parts,'action={<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>setPartOpen(true)}><PackagePlus aria-hidden="true"/>{t("asset.recordPart")}</button>}',"<table","parts used");
 assert.ok(parts.includes('<InFrontDialog open={partOpen} onClose={()=>setPartOpen(false)} title={t("asset.recordPart")}'));
 assert.doesNotMatch(parts.replace(/<InFrontDialog[\s\S]*?<\/InFrontDialog>/g,""),/<form/);
 for(const id of ["m23d-hold-kind","m23d-hold-reason","m23d-hold-notice","m23x-part","m23x-lot","m23x-qty","m23x-unit","m23x-sm"])assert.ok(src.includes('id="'+id+'"'),id);
});

test("allergy list: 'Record an allergy' is the filled action in the head of the list, not a row of buttons under it",()=>{
 const src=read("components/allergies/AllergyWorkbench.tsx");
 const list=part(src,'aria-labelledby="al-entries"','aria-labelledby="al-assess"');
 before(list,'{t("recordAllergy")}</>,{className:"button-primary"})}',"<EntryTable","allergy list");
 before(list,'{t("startReconciliation")}</>,{className:"button-secondary"})}',"<EntryTable","allergy list");
 assert.equal((list.match(/button-primary/g)??[]).length,1,"one filled action");
 assert.doesNotMatch(list.slice(list.indexOf("<EntryTable")),/<button|go\("M07-S0[23]"/,"nothing to press under the list");
});

test("lists that already open in front keep doing so",()=>{
 const lab=read("components/lab/ExpectedResultWorklist.tsx");
 before(lab,"<WorklistTable","<InFrontDialog open={Boolean(row)}","awaited results");
 assert.doesNotMatch(lab.slice(lab.indexOf("return <Panel")).replace(/<InFrontDialog[\s\S]*?<\/InFrontDialog>/g,""),/<form/);
 const med=read("components/medication/MedicationWorkbench.tsx");
 assert.ok(med.includes('actions={<Link className={"button-primary "+drawn.headAction} href={here("M08-S03")}'),"new order: in the head");
});

test("onboarding list: one 44px control in a cell, no box around it, the head-of-department tick on the line of the select",()=>{
 const src=read("components/identity-and-access/admin-it/StaffOnboarding.tsx");
 const table=part(src,'<table className="list-rows"><caption className="visually-hidden">{t("Staff without an account"',"</table>");
 assert.doesNotMatch(table,/cx-form/,"no boxed form inside a row");
 assert.ok(table.includes('<td data-l={cols[4]}><div className={css.jobs}>'));
 const job=part(table,"<div key={i} className={css.job}>","</div>;})}");
 before(job,"<select aria-label",'{job?.has_head_rights&&<label className="chk">',"select then tick, in one line box");
 assert.ok(src.includes('<div className={css.pickAll}><label className="chk"><input type="checkbox" checked={allPicked}'));
 const css=read("components/identity-and-access/admin-it/admin-it.module.css");
 assert.match(css,/\.root \.job\{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;min-width:0\}/);
 assert.match(css,/\.root \.job select\{[^}]*height:var\(--control-height,44px\)[^}]*border:1px solid var\(--line2\)/);
 assert.match(css,/\.root \.jobs\{display:flex;flex-direction:column;gap:6px;min-width:0\}/);
 const mine=css.slice(css.indexOf("/* Onboarding list (the model list)"));
 assert.doesNotMatch(mine,/z-index|box-shadow|\.jobs\{[^}]*border/);
});
