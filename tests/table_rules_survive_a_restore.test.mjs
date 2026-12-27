// A rule of a table (CHECK) is tested while a backup is restored, with an empty search path. A function used there that calls another function of ours by its short name
// fails, and the rows are lost to the restore. Found on 27 December 2026 for V1590; V1611 gives those functions their own search path.
import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
const DB=new URL("../services/clinical-core/db/migration/",import.meta.url);
const version=f=>Number(/^V(\d+)__/.exec(f)[1]);
const sql=readdirSync(DB).filter(f=>/^V\d+__.*\.sql$/.test(f)).sort((a,b)=>version(a)-version(b)).map(f=>readFileSync(new URL(f,DB),"utf8").replace(/--[^\n]*/g,"")).join("\n");
test("a function in the rule of a table finds its helpers during a restore",()=>{
 const body=new Map(),path=new Set();
 for(const m of sql.matchAll(/CREATE(?: OR REPLACE)? FUNCTION (?:public\.)?(\w+)\s*\((?:(?!CREATE )[^])*?AS (\$\w*\$)([^]*?)\2/gi)){body.set(m[1],m[3]);if(/SET search_path/i.test(m[0].slice(0,m[0].indexOf(m[2]))))path.add(m[1]);else path.delete(m[1]);}
 for(const m of sql.matchAll(/ALTER FUNCTION (?:public\.)?(\w+)\s*\([^)]*\) SET search_path/gi))path.add(m[1]);
 assert.ok(body.size>100,"the functions were read");
 const inRules=[...body.keys()].filter(n=>new RegExp("CHECK\\s*\\((?:[^;]*?)\\b"+n+"\\(").test(sql));
 assert.ok(inRules.includes("clinical_workflow_rule_protected"));
 const bad=inRules.filter(n=>!path.has(n)&&[...body.keys()].some(o=>o!==n&&new RegExp("(?<![.\\w])"+o+"\\s*\\(").test(body.get(n))));
 assert.deepEqual(bad,[],"give these functions SET search_path, as V1611 does");
});
