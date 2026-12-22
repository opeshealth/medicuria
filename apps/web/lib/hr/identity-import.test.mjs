import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {check,decode,finder,mask,oldIds,parse,toSend} from "./identity-import.ts";

// Invented people and numbers only.
const p=(id,staffId,staffNumber=staffId)=>({id,staffId,staffNumber,givenName:"Awa",familyName:"Test "+id});
const people=[p("a","NUR-000001-1"),p("b","NUR-000002-2","OLD-7"),p("c","NUR-000003-3"),p("d","NUR-000004-4")];
const old=oldIds([{on:"c",note:"As written. [ID 17: Awa Test] [ID 18: A. Test]"},{on:"d",note:"[ID 5: x]"},{on:"a",note:"[ID 5: y]"},{on:"a",note:"Confirm the licence."}]);
const find=finder(people,old);
const states=(text,held=new Map(people.map(x=>[x.id,{version:1,card:null}])))=>check(parse(text).rows,find,held).map(r=>r.state);

test("reads the CSV of Excel in either language, separator and encoding; type and expiry are noticed",()=>{
 assert.deepEqual(parse("Staff number,ID card number\r\nNUR-000001-1,\"100 200 300\"\r\n").rows,[{line:2,ref:"NUR-000001-1",card:"100 200 300"}]);
 const fr=parse("\uFEFFNuméro de la carte d’identité;Matricule;Type;Date d'expiration\n123456;17;CNI;2030-01-01\n;;;\n");
 assert.deepEqual([fr.rows,fr.extra],[[{line:2,ref:"17",card:"123456"}],true]);
 assert.equal(parse("Name,ID card number\nx,1").problem,"header");assert.equal(parse("").problem,"empty");assert.equal(parse("Staff number,ID card number\n").problem,"empty");
 assert.equal(parse("Staff number,ID card number\n"+"a,b\n".repeat(2001)).problem,"too_many");
 assert.equal(decode(Uint8Array.from([0x4e,0xe9]).buffer),"Né");assert.equal(decode(new TextEncoder().encode("Né").buffer),"Né");
});
test("a person is found by our number, the previous number or the old ID on their file; an old ID of two people finds nobody",()=>{
 assert.deepEqual(["nur-000001-1","OLD-7","17","0018","5","99",""].map(r=>find(r)?.id??null),["a","b","c","c",null,null,null]);
});
test("every line says what it would do",()=>{
 const held=new Map([["a",{version:3,card:null}],["b",{version:1,card:"AB-111 222"}],["c",{version:1,card:"999888"}]]);
 assert.deepEqual(states("Staff ID,CNI\nNUR-000001-1,12345678\nOLD-7,ab111222\n17,777666\nNUR-000004-4,5554443\nnobody,4443332",held),["ready","same","filled","unread","not_found"]);
 assert.deepEqual(states("Staff ID,CNI\nNUR-000001-1,1234567\n17,1234567\n18,7654321\nOLD-7,"),["repeated_number","repeated_person","repeated_person","no_number"]);
 assert.deepEqual(states("Staff ID,CNI\nNUR-000001-1,\"1,23E+11\"\nOLD-7,abcd\n17,12"),["bad_number","bad_number","bad_number"],"a number Excel shortened is refused");
 assert.deepEqual(states("Staff ID,CNI\nNUR-000001-1,999888\n17,777666",held),["repeated_number","filled"],"a number another person already has");
});
test("a filled value is replaced only with its own tick, and a second import of the same file sends nothing",()=>{
 const text="Staff ID,CNI\nNUR-000001-1,1234567\n17,777666";
 const before=check(parse(text).rows,find,new Map([["a",{version:1,card:null}],["c",{version:1,card:"999888"}]]));
 assert.deepEqual(toSend(before,new Set()).map(r=>r.person.id),["a"]);assert.deepEqual(toSend(before,new Set(["c"])).map(r=>r.person.id),["a","c"]);
 assert.deepEqual(toSend(check(parse(text).rows,find,new Map([["a",{version:2,card:"1234567"}],["c",{version:2,card:"777666"}]])),new Set(["a","c"])),[]);
});
test("only the last three characters are shown",()=>{assert.equal(mask("123456789"),"••••••789");assert.equal(mask("123"),"•••");assert.equal(mask(null),"");});
test("the screen sends each number in the body of the existing audited command, shows it masked only, and is for people who may edit staff files",()=>{
 const src=f=>readFileSync(new URL("../../components/hr/people/"+f,import.meta.url),"utf8"),ui=src("IdentityImport.tsx");
 assert.match(ui,/call\("POST",`staff\/\$\{r\.person!\.id\}\/details`,\{key,body:\{expectedVersion:r\.held!\.version,idCard:r\.card\}\}\)/);
 assert.doesNotMatch(ui,/console\.|localStorage|sessionStorage|URLSearchParams/);
 assert.equal((ui.match(/\.card/g)??[]).length,(ui.match(/mask\(r\.card\)|mask\(r\.held\?\.card\)|idCard:r\.card|r\.person!\.id\+"\|"\+r\.card|identity\?\.idCard/g)??[]).filter(x=>!x.includes("identity")).length,"no number is shown in full");
 assert.match(src("StaffRegister.tsx"),/caps\.can\(M24\.staffManage\)===true&&<Btn label=\{t\("Import identity numbers"/);
});
