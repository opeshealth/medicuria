// 2 January 2027: one look and WCAG 2.2 AA on every staff page (docs/spec/styling.md sections 2, 5, 7 and 10). Source-text checks: they read the
// sources, not a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = p => readFileSync(join(root, p), "utf8").replaceAll("\r\n", "\n");
const css = p => read(p).replace(/\/\*[\s\S]*?\*\//g, "");
const C = "apps/web/components/";
const globals = css("apps/web/app/globals.css");

test("the edge of a field reaches 3:1 on the page, in drawn pages and in the modules of the desks", () => {
  const lum = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const value = name => globals.match(new RegExp("--" + name + ":(#[0-9A-Fa-f]{6})"))[1];
  for (const ground of ["surface", "canvas"]) assert.ok(ratio(value("control-border"), value(ground)) >= 3, ground);
  assert.match(globals, /\[class\*="dw-"\]\[class\] :is\(input,select,textarea\):not\(\[aria-invalid="true"\]\)[^{]*\{border-color:var\(--control-border\)\}/);
  for (const [file, start] of [["beds/bed-board.module.css", ".roundField input"], ["dashboards/diagnostics/diagnostics.module.css", ".qcInput{"],
    ["dashboards/nurse/nurse.module.css", ".news2Field input"], ["nursing/nurse-page.module.css", ".search{"], ["nursing/ward-round.module.css", ".search.search{"],
    ["scheduling/reception-drawn.module.css", ".rdSearch{"], ["triage/ConsultationQueue.module.css", ".pageSearch{"], ["print-lists/print-lists.css", ".pl-choices :is(select,input)"]]) {
    const rule = css(C + file).split("\n").find(l => l.trim().startsWith(start) && l.includes("border:1px"));
    assert.ok(rule?.includes("var(--control-border)"), file + " " + start);
  }
});

test("a search box that hides the ring of its field shows it on its frame", () => {
  assert.match(globals, /label\.cx-search:focus-within\{outline:2px solid var\(--focus\)/);
  assert.match(css(C + "dashboards/diagnostics/pharmacy-home.module.css"), /\.phSearch:focus-within,\.phFind:focus-within\{outline:2px solid var\(--focus\)/);
  for (const f of ["nurse-page", "ward-round"]) assert.match(css(C + "nursing/" + f + ".module.css"), /\.search:focus-within\{outline:2px solid var\(--focus\)/, f);
});

test("a row action is filled and 32px high, also where the button has no class or a module class", () => {
  assert.match(globals, /table:is\(\.list-rows,\.list-look\) tbody td button:not\(\[class\][^{]*:not\(:disabled\)\{background-color:var\(--action\)/);
  for (const f of ["shared-pickers/actions.module.css", "notifications/notification-actions.module.css", "dashboards/office/office.module.css"])
    assert.match(css(C + f), /:global\(table:is\(\.list-rows,\.list-look\)\) tbody td [^{]*\{[^}]*min-height:var\(--control-height-row\)/, f);
});

test("the tables of the chart and of the note take the one list look", () => {
  for (const f of ["consultation/ConsultationOverview.tsx", "consultation/ConsultationOnePage.tsx"]) {
    const src = read(C + f);
    assert.ok(src.includes('className="cvw-table list-look"'), f);
    assert.ok(!src.includes('className="cvw-table"'), f);
  }
  assert.ok(read(C + "notes/NoteWorkbench.tsx").includes('<div className="syn-note-table"><table className="list-look">'));
});

test("the words of an error are tied to the field they are about", () => {
  // file, id of the words as written in the source, number of fields that name them
  for (const [file, id, fields] of [["clinical-documents/ClinicalDocuments.tsx", "ddc-said", 4], ["clinical-documents/NurseDocumentCreate.tsx", "ndc-said", 4],
    ["nursing/NurseCarePlanForm.tsx", "cp-said", 1], ["dashboards/nurse/NurseIncidents.tsx", "inc-said", 3], ["dashboards/doctor/drawn/DoctorIncidents.tsx", "inf-said", 7],
    ["nursing/NurseDoctorOrders.tsx", "no-said", 1], ["nursing/NurseTriage.tsx", "nt-said", 2], ["nursing/NurseVitalsRecord.tsx", "nv-said", 2],
    ["nursing/NurseWriteHandover.tsx", "ho-said", 4], ["nursing/WardRound.tsx", "w_said", 3], ["triage/TriageAssessmentWorkspace.tsx", "m03-s03-decl-err", 3]]) {
    const src = read(C + file);
    assert.equal(src.match(new RegExp('aria-describedby=\\{[^}]*\\?"' + id + '":', "g"))?.length, fields, file);
    assert.match(src, new RegExp('(?:textId|\\bid)="' + id + '"'), file);
  }
  assert.match(read(C + "ui/SavedNotice.tsx"), /<span id=\{textId\} lang=\{lang\}>\{notice\.text\}<\/span>/);
  assert.equal(read(C + "nursing/VitalField.tsx").match(/aria-describedby=\{invalid\?prefix\+"-said":undefined\}/g)?.length, 2);
});

test("no screen text of the laboratory and pharmacy homes is smaller than 12px", () => {
  for (const f of ["lab-home", "pharmacy-home"])
    for (const [, size] of css(C + "dashboards/diagnostics/" + f + ".module.css").matchAll(/font-size:([\d.]+)px/g)) assert.ok(+size >= 12 || +size === 0, f + " " + size);
});

test("a row of tabs with one tab stop is moved with the arrow keys", () => {
  for (const f of ["dashboards/doctor/drawn/GenericDrawn.tsx", "forms-and-documents/TemplatePreview.tsx"]) {
    const src = read(C + f);
    assert.match(src, /role="tab"[\s\S]{0,260}onKeyDown=\{e=>\{if\(e\.key!=="ArrowRight"&&e\.key!=="ArrowLeft"\)return;/, f);
  }
});

test("the laboratory analyser and send-out boxes keep the focus, close on Escape and give the focus back", () => {
  const src = read(C + "lab/drawn/LabAnalyserSendout.tsx");
  assert.equal(src.match(/useKeepFocus\(true,box,onClose\);/g)?.length, 2);
  assert.equal(src.match(/<div ref=\{box\} className=\{f\.box\} role="dialog" aria-modal="true"/g)?.length, 2);
  assert.equal(src.match(/role="dialog"/g)?.length, 2, "a new box of this page needs the same");
});

test("the second triage, the laboratory proposals and the transport delay say their error at the field", () => {
  const again = read(C + "nursing/NurseTriageAgain.tsx");
  assert.ok(again.includes('textId="na-said"') && again.includes('<VitalField key={id} prefix="na"'));
  assert.equal(again.match(/aria-describedby=\{bad===id\?"na-said":undefined\}/g)?.length, 2);
  const lab = read(C + "lab/LabDrawnPages.tsx");
  assert.equal(lab.match(/<span id=\{"lab-note-"\+id\}/g)?.length, 2);
  assert.ok(lab.includes('<p id="pf-said"'));
  const trip = read(C + "transport/TransportActionsPanel.tsx");
  assert.match(trip, /id="m25-exc-delay-said" className="field-error" role="alert">\{lang==="fr"\?"Écrivez un nombre entier de minutes/);
});
