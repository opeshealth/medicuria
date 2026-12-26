/**
 * The log of the operations service names the command and the kind of error.
 * Reads the source only; needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const base=new URL("../services/operations-core/src/main/java/",import.meta.url);
test("no log line of the operations service is given a whole error",()=>{
 const files=readdirSync(base,{recursive:true}).map(String).filter(f=>f.endsWith(".java"));let lines=0;
 for(const f of files)for(const line of readFileSync(new URL(f.replaceAll("\\","/"),base),"utf8").split("\n"))if(/\bLOG\.log\(/.test(line)){
  lines++;assert.doesNotMatch(line,/\bLOG\.log\([^;]*,\s*(?:e|ex|error|failure)\s*\);/,f);
 }
 assert.ok(files.length>100&&lines>=4,"the source was read");
});
