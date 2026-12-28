// Finding OW1: the separators come by themselves while a date is typed (day, slash, month, slash, year), also after a correction and after a
// paste, and every date of birth box of patient registration has that behaviour from the one helper (apps/web/lib/date-input.ts).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),web=path.join(root,"apps/web");
const d=await import(pathToFileURL(path.join(web,"lib/date-input.ts")).href);
const DMY={dateFormat:"DD/MM/YYYY",timeFormat:"24H"},MDY={dateFormat:"MM/DD/YYYY",timeFormat:"12H"},YMD={dateFormat:"YYYY-MM-DD",timeFormat:"24H"};
const type=(from,keys,kind="date",f=DMY)=>[...keys].reduce((t,c)=>d.typeDateInput(t,t+c,kind,f),from);
const back=t=>d.typeDateInput(t,t.slice(0,-1),"date",DMY);

test("the slash appears after the day and after the month, then the year",()=>{
 const seen=[];let t="";
 for(const c of "14031985"){t=d.typeDateInput(t,t+c,"date",DMY);seen.push(t);}
 assert.deepEqual(seen,["1","14/","14/0","14/03/","14/03/1","14/03/19","14/03/198","14/03/1985"]);
 assert.equal(d.readDateInput(t,"date",DMY),"1985-03-14");
 assert.equal(type("","14031985","date",{}),"14/03/1985","no setting read yet: day first");
 assert.equal(type("","03141985","date",MDY),"03/14/1985");
 assert.equal(type("","19850314","date",YMD),"1985-03-14");
});
test("backspace across a slash is not fought, and the slash comes back with the next digit",()=>{
 assert.equal(back("14/03/"),"14/03");assert.equal(back("14/"),"14");assert.equal(back("14/03/1985"),"14/03/198");
 assert.equal(type("14/03","1"),"14/03/1","the month was complete: the next digit starts the year");
 assert.equal(type("14","0"),"14/0","the day was complete: the next digit starts the month");
 assert.equal(type(back(back("14/03/")),"51985"),"14/05/1985","month corrected from 03 to 05");
 assert.equal(type("1985","0","date",YMD),"1985-0");assert.equal(type("1985-03","1","date",YMD),"1985-03-1");
});
test("a pasted date gets its slashes: with them, or digits only",()=>{
 assert.equal(d.typeDateInput("","14/03/1985","date",DMY),"14/03/1985");
 assert.equal(d.typeDateInput("","14031985","date",DMY),"14/03/1985");
 assert.equal(d.typeDateInput("12/","14031985","date",DMY),"14/03/1985","pasted over what was there");
 assert.equal(d.typeDateInput("","19850314","date",YMD),"1985-03-14");
 assert.equal(d.typeDateInput("","140319850930","datetime-local",DMY),"14/03/1985 09:30");
 assert.equal(d.typeDateInput("","1403","date",DMY),"14/03/","a pasted beginning is ready for the year");
 assert.equal(d.readDateInput(d.typeDateInput("","14031985","date",DMY),"date",DMY),"1985-03-14");
});
test("a date holds no more than its eight digits",()=>{
 assert.equal(type("14/03/1985","7"),"14/03/1985");
 assert.equal(type("","140319857777"),"14/03/1985");
 assert.equal(type("1985-03-14","7","date",YMD),"1985-03-14");
 assert.equal(d.typeDateInput("","1403198577","date",DMY),"14/03/1985","a paste that is too long is cut at the year");
 assert.equal(type("14/03/1985 09:30","7","datetime-local"),"14/03/1985 09:307","a time may go on (seconds): left to the reader");
});
test("what is not a digit is left to the person and to the words under the box",()=>{
 assert.equal(type("","ab"),"ab");assert.equal(d.readDateInput("ab","date",DMY),null);
 assert.equal(type("14/","/"),"14/","a typed separator is not doubled");
 assert.equal(type("","1/3/1985"),"1/3/1985","one-digit day and month typed with their slashes");
 assert.equal(d.typeDateInput("14/03/1985","14/x03/1985","date",DMY),"14/x03/1985","typed in the middle: nothing is moved");
 assert.equal(d.typeDateInput("14/03/1985","","date",DMY),"");
});
test("every date of birth box of patient registration uses the shared date behaviour",()=>{
 const read=p=>readFileSync(path.join(web,p),"utf8");
 // The registry form (new patient): the platform's date box, value YYYY-MM-DD as before.
 const registry=read("components/registry/RegistrationForm.tsx");
 assert.match(registry,/import \{DateInput\} from "\.\.\/ui\/DateInput"/);
 assert.match(registry,/text\("dob",t\.dob,\{required:true,type:"date"\}\)/);
 assert.match(registry,/<DateInput id=\{"rg-"\+k\} type=\{opts\.type\?\?"text"\}/);
 // The platform's box adds the separators with the one helper.
 assert.match(read("components/ui/DateInput.tsx"),/typeDateInput\(text,e\.target\.value,kind,format\)/);
 // Reception "Register patient" and "Correct details": either the platform's date box (type "date") or the helper on the text box.
 const shared=(src,near)=>{const at=src.indexOf(near);assert.notEqual(at,-1,near);const line=src.slice(src.lastIndexOf("\n",at)+1,src.indexOf("\n",at));return /typeDateInput\(|type="date"|,"date"\)/.test(line);};
 const pages=read("components/dashboards/office/ReceptionPages.tsx");
 assert.ok(/text\("dob",t\.dob,"date"\)/.test(pages)||shared(pages,'<DateInput id={"rx-reg-"+k}'),"reception Register patient: date of birth without the shared behaviour");
 assert.ok(shared(read("components/dashboards/office/ReceptionWorkflows.tsx"),"label={t.dob} value={f.cd}"),"reception Correct details: date of birth without the shared behaviour");
});
test("the registry's search by name and birth date uses the platform's date box",()=>{
 const src=readFileSync(path.join(web,"components/registry/PatientAttributes.tsx"),"utf8");
 assert.match(src,/<DateInput id="sr-dob" type="date" value=\{dob\}/);
 assert.doesNotMatch(src,/YYYY-MM-DD\)|AAAA-MM-JJ\)/,"the box says its own format");
});
