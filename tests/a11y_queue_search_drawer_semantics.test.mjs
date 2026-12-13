/**
 * Keyboard and screen-reader paths on three clinical surfaces (read from source, like the other web contracts):
 * the triage queue rows, the nurse dashboard search boxes, and the consultation drawer.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

// Drawn nurse triage queue (3-nurse.html, 13 Dec 2026): each row has one worded button ("Triage" or its first step); the patient's name is a
// keyboard button that opens "Next steps for this patient", where the worded links to assess, reassess, hand over, the chart and the bed board are.
test("triage queue: every patient's worded, keyboard-reachable links to reassess, the chart and the bed board are one keypress from the row",()=>{
 const src=read("app/workforce/clinical/TriageQueueWorkspace.tsx");
 const start=src.indexOf('<section id="m03-focused"'),panel=src.slice(start,src.indexOf("</section>",start));
 assert.ok(start>0&&panel.length>0,"next steps panel found");
 for(const [screen,word] of [["M03-S03","t.toAssess"],["M03-S04","t.toReassess"],["M03-S05","t.toHandover"],["M05-S01","t.toChart"],["M04-S04","t.toBeds"]]){
  const link=new RegExp('<Link className="button-secondary" href=\\{[^>]*'+(screen==="M03-S03"?"caseHref\\(focusedRow\\)":'screenPath\\("'+screen+'"\\)')+'[^>]*onClick=\\{handoff\\(focusedRow\\.patientId\\)\\}>\\s*<[A-Za-z]+ aria-hidden="true"/>\\{'+word.replace(".","\\.")+'\\}</Link>');
  assert.match(panel,link,word+" is a real link with its word for the chosen patient");
 }
 assert.ok(!/aria-hidden="true"[^>]*href/.test(panel),"none of the links is hidden");
 assert.match(src,/<button type="button" className=\{q\.open\} aria-expanded=\{focusedCaseId===r\.caseId\} aria-controls="m03-focused"/,"the name is a keyboard button that opens the panel");
 assert.match(src,/<td data-label=\{t\.actions\}>\{rowActions\(r,"row"\)\}<\/td>/,"the drawn button sits in the row's own labelled cell");
 assert.match(src,/<table className="list-rows">/,"still the shared patient list");
 for(const key of ["toAssess","toReassess","toHandover","toChart","toBeds"])
  assert.equal([...src.matchAll(new RegExp("\\b"+key+':"[^"]+"',"g"))].length,2,key+" has an English and a French word");
});

test("nurse dashboard: the accessible name of each search box is on the input, not on a wrapping label",()=>{
 const src=read("components/dashboards/nurse/NurseDashboard.tsx");
 assert.ok(!/<label[^>]*aria-label/.test(src),"no aria-label on a <label>");
 const boxes=[...src.matchAll(/<label className=\{styles\.boardSearch\}>\s*<Search aria-hidden="true"\/>\s*<input type="search"(.*?)\/>/g)];
 assert.equal(boxes.length,5,"five search boxes");
 for(const [,attrs] of boxes)assert.match(attrs,/aria-label=\{lang==="fr"\?"[^"]+":"[^"]+"\}/,"named in French and English on the control");
});

test("consultation drawer: suggested diagnoses are plain pressed-state buttons in a named group, named in both languages; headings do not skip a level",()=>{
 const src=read("components/consultation/ConsultationDrawers.tsx");
 assert.ok(!src.includes('role="listbox"')&&!src.includes('role="option"'),"no listbox role without listbox keyboard behaviour");
 assert.ok(!src.includes('aria-label="ICD-10 presets"'),"no English-only name");
 assert.match(src,/<div className="cvw-preset-list" role="group" aria-label=\{fr\?"[^"]+":"[^"]+"\}>/);
 assert.match(src,/<button key=\{item\.code\} type="button" aria-pressed=\{dxCode===item\.code\}/,"the chosen suggestion is announced");
 assert.match(src,/<header className="cvw-drawer-head">\s*<div>\s*<h2>/,"the drawer title is the dialog's level-two heading");
 assert.ok(!/<h4/.test(src),"no heading jumps from level two to level four");
 const css=read("components/consultation/consultation-overview.css");
 assert.match(css,/\.cvw-drawer-head h2\{[^}]*font-size:var\(--type-section-title\)/,"the title keeps its look");
});
