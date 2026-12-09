// InFrontDialog close rules: a clean dialog closes, unsaved input asks first (inline, no second modal), a busy dialog never closes.
import test from "node:test";
import assert from "node:assert/strict";
import {decideClose,IN_FRONT_TEXT} from "./in-front-dialog.ts";

const user=["escape","backdrop","close"];

test("a clean dialog closes on Escape, backdrop and the close button",()=>{
 for(const reason of user)assert.equal(decideClose({reason,dirty:false,busy:false,dismissible:true}),"close",reason);
});
test("unsaved input asks before closing instead of losing it",()=>{
 for(const reason of user)assert.equal(decideClose({reason,dirty:true,busy:false,dismissible:true}),"ask",reason);
});
test("a command in flight blocks every close, including done",()=>{
 for(const reason of [...user,"done"])for(const dirty of [true,false])assert.equal(decideClose({reason,dirty,busy:true,dismissible:true}),"block",reason);
});
test("a safety lock ignores Escape, backdrop and X but the caller can still finish",()=>{
 for(const reason of user)assert.equal(decideClose({reason,dirty:false,busy:false,dismissible:false}),"block",reason);
 assert.equal(decideClose({reason:"done",dirty:false,busy:false,dismissible:false}),"close");
});
test("done (confirmed save or explicit discard) closes even when dirty",()=>{
 assert.equal(decideClose({reason:"done",dirty:true,busy:false,dismissible:true}),"close");
});
test("chrome text exists in English and French with the same keys",()=>{
 assert.deepEqual(Object.keys(IN_FRONT_TEXT.en).sort(),Object.keys(IN_FRONT_TEXT.fr).sort());
 for(const lang of ["en","fr"])for(const v of Object.values(IN_FRONT_TEXT[lang]))assert.ok(v.trim().length>0);
});
