/** Document archive: words typed under "Fill in" and not saved survive pressing "Print and history" or "Sign or amend". */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DRAFT_WORDS,draftOnOpen,draftSaved,keepDraft,withDraft} from "../apps/web/lib/forms-and-documents/document-draft.ts";
const read=f=>readFileSync(new URL("../apps/web/components/forms-and-documents/"+f,import.meta.url),"utf8");
const doc=(more={})=>({itemId:"d1",itemVersion:3,values:{reason:"Stored",plan:"Rest"},language:"en",...more});

test("the words come back when the same document opens again",()=>{
 const drafts=new Map();
 keepDraft(drafts,doc(),{reason:"Typed",plan:"Rest"},"fr");
 assert.equal(draftOnOpen(drafts,doc()),"back");
 assert.deepEqual(withDraft(doc(),drafts.get("d1")),{values:{reason:"Typed",plan:"Rest"},language:"fr"});
 assert.equal(draftOnOpen(drafts,doc({itemId:"d2"})),"none");
});
test("a field that was emptied stays empty",()=>{
 const drafts=new Map();
 keepDraft(drafts,doc(),{reason:"",plan:"Rest"},"en");
 assert.equal(withDraft(doc(),drafts.get("d1")).values.reason,"");
});
test("a newer version is never written over in silence, and keeps what another person saved in other fields",()=>{
 const drafts=new Map(),newer=doc({itemVersion:4,values:{reason:"Stored",plan:"Changed by a colleague"}});
 keepDraft(drafts,doc(),{reason:"Typed",plan:"Rest"},"en");
 assert.equal(draftOnOpen(drafts,newer),"ask");
 assert.deepEqual(withDraft(newer,drafts.get("d1")).values,{reason:"Typed",plan:"Changed by a colleague"});
});
test("nothing is kept when the words are stored: typed back, or saved although the answer was lost",()=>{
 const drafts=new Map();
 keepDraft(drafts,doc(),{reason:"Typed",plan:"Rest"},"en");
 assert.equal(draftOnOpen(drafts,doc({itemVersion:4,values:{reason:"Typed",plan:"Rest"}})),"none");
 assert.equal(drafts.size,0);
 keepDraft(drafts,doc(),{reason:"Typed",plan:"Rest"},"en");keepDraft(drafts,doc(),doc().values,"en");
 assert.equal(drafts.size,0);
});
test("a save forgets what was sent, not what was typed since",()=>{
 const drafts=new Map();
 keepDraft(drafts,doc(),{reason:"One"},"en");
 const sent=drafts.get("d1");
 keepDraft(drafts,doc(),{reason:"Two"},"en");draftSaved(drafts,"d1",sent);
 assert.equal(drafts.get("d1").values.reason,"Two");
 draftSaved(drafts,"d1",drafts.get("d1"));
 assert.equal(drafts.size,0);
});
test("the archive holds the words, and empties them for another person or when the right is gone",()=>{
 const archive=read("DocumentArchive.tsx"),panel=read("DocumentContentPanel.tsx");
 assert.match(archive,/<DocumentContentPanel [^>]*drafts=\{drafts\.current\}/);
 assert.match(archive,/s===403\)\{[^}]*drafts\.current\.clear\(\)/);
 assert.match(archive,/useForgetOnNewPerson\(\(\)=>\{[^}]*drafts\.current\.clear\(\)/);
 assert.match(panel,/draftOnOpen\(drafts,c\)/);
 assert.match(panel,/keepDraft\(drafts,content,/);
 assert.doesNotMatch(panel+archive,/localStorage|sessionStorage/);
 assert.deepEqual(Object.keys(DRAFT_WORDS.en),Object.keys(DRAFT_WORDS.fr));
});
