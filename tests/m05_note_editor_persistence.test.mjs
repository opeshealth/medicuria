/**
 * The note editor after a save: only the part that was confirmed is marked as saved, and text not yet saved is never lost or moved to
 * another note.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {noteDraftChanged,reconcileNoteDraft,savedNotePart} from "../apps/web/lib/clinical-notes-and-diagnoses/note-editor-state.ts";

const stored={id:"synthetic-note",title:"Stored title",body:"Stored body",sections:{history:"Stored history",assessment:"Stored assessment"}};
const draft=()=>({title:"Unsent title",body:"Unsent body",sections:{history:"Unsent history",assessment:"Unsent assessment"},amendmentBody:"Unsent amendment"});

test("a title-only save preserves unsent body and every other section",()=>{
 const pending=draft();
 const result=reconcileNoteDraft(stored,{...stored,title:"Acknowledged title"},pending,savedNotePart("note.title_draft",{}));
 assert.equal(result.title,"Acknowledged title");
 assert.equal(result.body,"Unsent body");
 assert.deepEqual(result.sections,pending.sections);
 assert.equal(result.amendmentBody,"Unsent amendment");
 assert.equal(noteDraftChanged({...stored,title:"Acknowledged title"},result),true);
});

test("a body-only save preserves the unrelated title and sections",()=>{
 const result=reconcileNoteDraft(stored,{...stored,body:"Acknowledged body"},draft(),savedNotePart("note.write_draft",{}));
 assert.equal(result.title,"Unsent title");
 assert.equal(result.body,"Acknowledged body");
 assert.deepEqual(result.sections,draft().sections);
});

test("acknowledging one section never clears other unsaved section values",()=>{
 const result=reconcileNoteDraft(stored,{...stored,sections:{...stored.sections,history:"Acknowledged history"}},draft(),savedNotePart("note.set_section",{section:"history"}));
 assert.deepEqual(result.sections,{assessment:"Unsent assessment"});
 assert.equal(result.title,"Unsent title");
 assert.equal(result.body,"Unsent body");
});

test("acknowledged section removal clears only the removed editor key",()=>{
 const result=reconcileNoteDraft(stored,{...stored,sections:{assessment:stored.sections.assessment}},draft(),savedNotePart("note.remove_section",{section:"history"}));
 assert.deepEqual(result.sections,{assessment:"Unsent assessment"});
});

test("untouched fields adopt authoritative readback and reverted section edits are clean",()=>{
 const pending={title:stored.title,body:stored.body,sections:{history:stored.sections.history},amendmentBody:stored.body};
 const incoming={...stored,title:"Server title",body:"Server body",sections:{history:"Server history"}};
 const result=reconcileNoteDraft(stored,incoming,pending,{field:"none"});
 assert.deepEqual(result,{title:"Server title",body:"Server body",sections:{},amendmentBody:"Server body"});
 assert.equal(noteDraftChanged(incoming,result),false);
});

test("a different authorized note starts from that record without transferring text",()=>{
 const incoming={id:"different-synthetic-note",title:"Other title",body:"Other body",sections:{}};
 assert.deepEqual(reconcileNoteDraft(stored,incoming,draft(),{field:"none"}),{title:"Other title",body:"Other body",sections:{},amendmentBody:"Other body"});
});

test("amendment readback acknowledges only the saved amendment body",()=>{
 const result=reconcileNoteDraft(stored,{...stored,body:"Persisted amendment"},draft(),savedNotePart("note.update_amendment",{}));
 assert.equal(result.amendmentBody,"Persisted amendment");
 assert.equal(result.title,"Unsent title");
 assert.equal(result.body,"Unsent body");
});

test("reconciliation never mutates the stored snapshot or another pending draft",()=>{
 const previous=structuredClone(stored),pending=draft(),before=structuredClone(pending);
 reconcileNoteDraft(previous,{...stored,title:"Saved"},pending,{field:"title"});
 assert.deepEqual(previous,stored);
 assert.deepEqual(pending,before);
 assert.equal(noteDraftChanged(stored,{title:stored.title,body:stored.body,sections:{history:stored.sections.history},amendmentBody:""}),false);
});