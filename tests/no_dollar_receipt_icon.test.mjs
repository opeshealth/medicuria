// The Lucide icon "Receipt" is drawn with a dollar sign. Hospitals here work in CFA francs and the approved drawings show a receipt with
// plain lines, which Lucide calls "ReceiptText". No screen may bring the dollar one in.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const web=fileURLToPath(new URL("../apps/web/",import.meta.url));
const files=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==="node_modules"?[]:files(join(dir,e.name))):/\.tsx?$/.test(e.name)?[join(dir,e.name)]:[]);
/** Names taken from lucide-react, before any "as". */
const taken=source=>[...source.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']lucide-react["']/g)]
 .flatMap(m=>m[1].split(",").map(x=>x.trim().split(/\s+as\s+/)[0].trim()));

test("the reader of imports sees a plain and a renamed icon",()=>{
 assert.deepEqual(taken('import {Pill,Receipt} from "lucide-react";'),["Pill","Receipt"]);
 assert.deepEqual(taken('import {ReceiptText as Receipt} from "lucide-react";'),["ReceiptText"]);
});

test("no component shows the receipt icon with a dollar sign",()=>{
 const found=["components","app"].flatMap(d=>files(join(web,d)))
  .filter(f=>taken(readFileSync(f,"utf8")).some(n=>n==="Receipt"||n==="ReceiptIcon"||n==="LucideReceipt")).map(f=>f.slice(web.length).replaceAll("\\","/"));
 assert.deepEqual(found,[]);
});
test("the menus name the receipt with plain lines, and the shell can draw it",()=>{
 for(const f of ["role-nav","job-nav"])assert.doesNotMatch(readFileSync(join(web,"lib/app-shell",f+".json"),"utf8"),/"icon": ?"Receipt"/,f);
 assert.match(readFileSync(join(web,"components/app-shell/AppShell.tsx"),"utf8").match(/DRAWN_ICONS[^=]*=\{([\s\S]*?)\};/)[1],/\bReceiptText\b/);
});
