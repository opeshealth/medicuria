// Every English word a drawn theatre or ward screen asks of the drawing's dictionary (w("…") in components, w13/w14 of drawn-work) has the drawing's French pair.
import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const root=new URL("../apps/web/components/",import.meta.url);
const read=f=>readFileSync(new URL(f,root),"utf8");
const dict=n=>{const src=read(`drawn-work/words${n}.ts`);const m=src.match(/FR\d+:Record<string,string>=\{([\s\S]*?)\n\};/);const base=JSON.parse("{"+m[1].replace(/,\s*$/,"")+"}");const ex=read("drawn-work/words-extra.ts").match(new RegExp("X"+n+":Record<string,string>=\\{([\\s\\S]*?)\\n\\};"));const extra={};for(const e of ex[1].matchAll(/"((?:[^"\\\\]|\\\\.)*)":"((?:[^"\\\\]|\\\\.)*)"/g))extra[JSON.parse(`"${e[1]}"`)]=JSON.parse(`"${e[2]}"`);return {...base,...extra};};
const check=(files,d)=>{
 const missing=[];
 for(const f of files){
  const src=read(f);
  for(const m of src.matchAll(/\bw\("((?:[^"\\]|\\.)*)"\)/g))if(!(JSON.parse('"'+m[1]+'"') in d))missing.push(f+": "+m[1]);
  for(const m of src.matchAll(/\bw\((?:l|locale|lang),"((?:[^"\\]|\\.)*)"\)/g))if(!(JSON.parse('"'+m[1]+'"') in d))missing.push(f+": "+m[1]);
 }
 return missing;
};
test("theatre screens use only words the theatre drawing has in French",()=>{
 const d=dict(13);
 assert.ok(Object.keys(d).length>600);
 assert.deepEqual(check(["surgery-and-theatre/TheatreHome.tsx","surgery-and-theatre/TheatreCssd.tsx","surgery-and-theatre/M14Workbench.tsx","surgery-and-theatre/M14ConfigPanel.tsx"],d),[]);
});
test("ward and maternity screens use only words the wards drawing has in French",()=>{
 const d=dict(14);
 assert.ok(Object.keys(d).length>600);
 assert.deepEqual(check(["wards-maternity/WardsHome.tsx","wards-maternity/MaternityDrawn.tsx","wards-maternity/maternity-forms.ts"],d),[]);
});
