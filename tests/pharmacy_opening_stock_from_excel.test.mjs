// Owner, 28 December 2026: "Stock will be loaded via Excel. Build a template for them to download and fill and upload." The order covers the
// pharmacy's medicines too. Source-level: the database, the service, the contract, the settings, the web door and the page say the same thing.
// The database test (MedicineOpeningPgIntegrationTest) proves the behaviour on PostgreSQL.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const JAVA="services/pharmacy-core/src/main/java/org/medicuria/pharmacy/",WEB="apps/web/components/medicine-opening-stock/";
const sql=read("services/pharmacy-core/db/migration/V1583__m13_opening_stock_from_excel.sql"),authority=read("services/pharmacy-core/db/runtime-authority/R013__m13_opening_stock_authority.sql"),
 service=read(JAVA+"MedicineOpeningService.java"),api=read(JAVA+"MedicineOpeningApi.java"),fileReader=read(JAVA+"MedicineOpeningFile.java"),
 words=read(WEB+"medicine-opening-words.ts"),page=read(WEB+"MedicineOpeningPage.tsx"),storeWords=read("apps/web/components/stores/opening-stock/opening-stock-words.ts");
const JOBS=["HEAD_PHARMACIST","PHARMACIST","HOSPITAL_DIRECTOR","ADMINISTRATOR"];

test("PostgreSQL keeps the file once, the second person and the picked leader, and the lines are only ever added",()=>{
 const flat=sql.replace(/\s+/g,""),has=(text,why)=>assert.ok(flat.includes(text.replace(/\s+/g,"")),why??text);
 has("CREATE TABLE medicuria_pharmacy.opening_imports(");has("CREATE TABLE medicuria_pharmacy.opening_import_lines(");
 has("CHECK(state IN ('WAITING','APPLIED','REFUSED'))");
 assert.match(flat,/CREATEUNIQUEINDEX\w+ONmedicuria_pharmacy\.opening_imports\([a-z_,]*file_sha256\)WHEREstate<>'REFUSED'/,"one file is applied once");
 // AGENTS.md section 4: the database check reads the setting stamped on the row.
 has("state <> 'APPLIED' OR decided_by <> uploaded_by OR single_person_allowed IS TRUE");
 assert.match(flat,/second_person_required\([^)]*'STOCK'\)/,"the pharmacy's own second-person rule for stock is the one that is read, not a second setting");
 has("state <> 'APPLIED' OR decided_as = 'UPLOADER' OR decided_as = ANY(string_to_array(approver_jobs,','))","another person applies only under a picked job");
 has("config_key = 'OPENING_STOCK_APPROVERS'");has("'HEAD_PHARMACIST'");
 has("forbid_mutation","the lines are append-only");
 assert.doesNotMatch(sql,/INSERT INTO medicuria_pharmacy\.(stock_ledger|batches|movement_requests)/,"the migration writes no stock");
 assert.match(authority,/FORCE ROW LEVEL SECURITY/);assert.match(authority,/opening_import_lines/);
 assert.doesNotMatch(authority,/GRANT[^;]*DELETE[^;]*opening_import/,"nothing of a file is removed by the service");
});

test("the service uses the pharmacy's own lawful stock path, never creates a medicine, and sends controlled lines into the register with two people",()=>{
 // Batch, then a receipt proposed by the sender and approved by the decider, then the ledger line: the path of every other receipt.
 for(const table of ["batches","movement_requests","stock_ledger"])assert.ok(service.includes('INSERT INTO "+S+"'+table),"apply writes "+table);
 assert.match(service,/'RECEIPT'/);assert.match(service,/REASON="OPENING_STOCK"/);assert.doesNotMatch(service,/opening_reason_not_configured/,"the reason is built in (V1584): no hospital adds it first");
 assert.doesNotMatch(service,/INSERT INTO[^;]*(formulary|medicine_reference|product_control)/i,"a medicine is never created from a file");
 assert.doesNotMatch(service+api,/DELETE FROM/,"and nothing is deleted");
 assert.match(service,/errors\.add\("medicine_not_on_list"\)/);
 assert.match(service,/controlled==0/,"the sender never applies a file with a controlled line alone");
 assert.match(service,/people\.checkProducts\(/,"one person alone passes the same check as any other stock movement");
 assert.match(service,/db\.audit\(a,key,"OPENING_STOCK",id,"APPLIED","WAITING","APPLIED"/);assert.match(service,/db\.audit\(a,key,"OPENING_STOCK",id,"SENT"/);assert.match(service,/db\.audit\(a,key,"OPENING_STOCK",id,"REFUSED"/);
 assert.match(service,/jdbc\.batchUpdate\(/,"the lines are inserted in one batch, not one round trip per line");
 assert.match(service,/LEADER_JOBS=List\.of\("HEAD_PHARMACIST","PHARMACIST","HOSPITAL_DIRECTOR","ADMINISTRATOR"\)/);
 assert.doesNotMatch(service,/FINANCE_MANAGER/,"a job without a right in the pharmacy cannot be picked");
 // The file reader is the pharmacy's own copy: no class of another service.
 assert.doesNotMatch(fileReader+service+api,/import (static )?org\.medicuria\.operations/);
 assert.match(fileReader,/opening_file_macros_refused/);assert.match(fileReader,/opening_file_type_refused/);
});

test("the contract names the eight routes, and the web door lets exactly them through with a file-sized body",()=>{
 const contract=JSON.parse(read("contracts/openapi/medicuria-m13-pharmacy-v1.json")),paths=contract.paths;
 const want={"/api/v1/pharmacy/opening-stock":["get","post"],"/api/v1/pharmacy/opening-stock/template":["get"],"/api/v1/pharmacy/opening-stock/check":["post"],"/api/v1/pharmacy/opening-stock/{id}":["get"],
  "/api/v1/pharmacy/opening-stock/{id}/lines/{offset}":["get"],"/api/v1/pharmacy/opening-stock/{id}/printed":["get"],"/api/v1/pharmacy/opening-stock/{id}/decision":["post"]};
 for(const [path,methods] of Object.entries(want)){assert.ok(paths[path],path);for(const m of methods)assert.ok(paths[path][m]?.operationId?.startsWith("openingStock"),m+" "+path);}
 for(const m of api.matchAll(/@(Get|Post)Mapping\("(\/opening-stock[^"]*)"\)/g))assert.ok(want["/api/v1/pharmacy"+m[2]]?.includes(m[1].toLowerCase()),m[0]);
 const policy=read("apps/web/lib/pharmacy/proxy-policy.ts"),door=read("apps/web/app/api/pharmacy/proxy/[...segments]/route.ts");
 for(const line of ['new RegExp("^opening-stock$"),','new RegExp("^opening-stock/template$"),','new RegExp("^opening-stock/"+U+"$"),','new RegExp("^opening-stock/"+U+"/lines/(0|[1-9][0-9]{0,4})$"),','new RegExp("^opening-stock/"+U+"/printed$"),',
  'new RegExp("^opening-stock/check$"),','new RegExp("^opening-stock/"+U+"/decision$"),'])assert.ok(policy.includes(line),line);
 assert.match(policy,/export function requestLimit\(method:"GET"\|"POST",route:string\):number\{return method==="POST"&&OPENING_FILE\.test\(route\)\?12\*1048576:8192;\}/,"only the two file routes take more than 8 KiB");
 assert.match(policy,/export function answerWaitMs\(route:string\):number\{return OPENING_SLOW\.test\(route\)\?60000:9000;\}/);
 assert.match(door,/const most=requestLimit\(method,route\);/);assert.match(door,/readBoundedBody\(request,most\)/);assert.match(door,/AbortSignal\.timeout\(answerWaitMs\(route\)\)/);
 assert.match(door,/opsCheckCsrf/);assert.match(door,/idempotency_key_required/);
});

test("the five settings are registered under their topic and reach the control panel; the second person is the pharmacy's existing rule",()=>{
 const all=JSON.parse(read("registers/facility-settings.d/pharmacy-opening-stock.json")),by=Object.fromEntries(all.map(s=>[s.key,s]));
 assert.deepEqual(Object.keys(by).sort(),["m13.openingStock.approvers","m13.openingStock.expiredAllowed","m13.openingStock.maxFileKb","m13.openingStock.maxRows","m13.openingStock.sameLineOnce"]);
 assert.equal(by["m13.openingStock.sameLineOnce"].default,true);assert.match(service,/SAME_LINE_ONCE="OPENING_STOCK_SAME_LINE_ONCE"/);
 assert.deepEqual(by["m13.openingStock.approvers"].default,["HEAD_PHARMACIST"]);assert.equal(by["m13.openingStock.maxRows"].default,5000);
 assert.equal(by["m13.openingStock.maxFileKb"].default,2048);assert.equal(by["m13.openingStock.expiredAllowed"].default,false);
 for(const s of all){assert.equal(s.module,"M13");assert.equal(s.ownerService,"pharmacy-core");assert.ok(s.labelFr&&s.helpFr&&s.basis,s.key);}
 const built=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),list=Array.isArray(built)?built:built.settings;
 for(const key of Object.keys(by))assert.equal(list.find(s=>s.key===key)?.topic?.[0],"Opening stock from Excel",key);
 assert.ok(list.some(s=>s.key==="m13.secondPerson.stock"),"the second person for stock is already a setting");
 assert.match(service,/MAX_ROWS="OPENING_STOCK_MAX_ROWS",MAX_KB="OPENING_STOCK_MAX_KB",EXPIRED_ALLOWED="OPENING_STOCK_EXPIRED_ALLOWED"/);
 const rules=read("apps/web/lib/facility-configuration/medicine-settings.ts"),forms=read("apps/web/components/facility-configuration/control-panel/forms/index.ts");
 for(const key of Object.keys(by)){assert.ok(rules.includes('"'+key+'":{key:"OPENING_STOCK_'),key);assert.ok(forms.includes('"'+key+'":PharmacyRule,'),key);}
 for(const job of JOBS)assert.ok(rules.includes(job+":["),job+" can be ticked");
});

test("the page says every answer in English and French, and holds no rule of its own",()=>{
 const section=name=>{const at=words.indexOf("export const "+name),end=words.indexOf("\n};",at);return words.slice(at,end);};
 const keys=name=>new Set([...section(name).matchAll(/^ ([a-z_A-Z]+):\[/gm)].map(m=>m[1]));
 const lineWords=keys("LINE_ERRORS"),fileWords=keys("FILE_ERRORS"),borrowed=new Set([...section("FILE_ERRORS").matchAll(/"([a-z_]+)"(?=[,\]])/g)].map(m=>m[1]));
 const lineCodes=new Set([...service.matchAll(/errors\.add\("([a-z_]+)"\)/g)].map(m=>m[1]));
 assert.ok(lineCodes.size>=18,"the line errors were found in the service: "+lineCodes.size);
 for(const code of lineCodes)assert.ok(lineWords.has(code),"a sentence for the line error "+code);
 const refusals=new Set([...(service+fileReader+api).matchAll(/"((?:opening|medicines)_[a-z_]+)"/g)].map(m=>m[1]));
 for(const code of [...refusals,"approver_must_be_independent","controlled_needs_two_people","permission_denied","refusal_reason_required","invalid_transition","pharmacy_unavailable","pharmacy_answer_lost"])
  assert.ok(fileWords.has(code)||borrowed.has(code)&&storeWords.includes("\n "+code+":["),"a sentence for the refusal "+code);
 assert.match(section("LINE_ERRORS"),/medicine_not_on_list:\["[^"]*Add it to the medicines list first/);
 for(const m of words.matchAll(/^ [a-zA-Z_]+:\["([^"]*)","([^"]*)"\],?$/gm)){assert.ok(m[1].length>3&&m[2].length>3,m[0]);assert.notEqual(m[1],m[2],m[0]);}
 const en=words.slice(words.indexOf(" en:{"),words.indexOf("\n fr:{")),fr=words.slice(words.indexOf("\n fr:{"),words.indexOf("\n};",words.indexOf("\n fr:{")));
 const names=t=>[...t.matchAll(/[,{\n ]([a-zA-Z]+):(?=["(\[])/g)].map(m=>m[1]).sort();
 assert.deepEqual(names(fr),names(en),"the French words are the English words, one for one");
 for(const job of [...JOBS,"UPLOADER"])assert.ok(section("JOBS").includes(" "+job+":["),job);
 assert.match(page,/className=\{cx\("button-secondary",css\.btn\)\}[^\n]*\{w\.download\}/);assert.match(page,/className=\{cx\("button-primary",css\.btn\)\}[^\n]*\{w\.upload\}/);
 assert.match(page,/<Table caption=/);assert.match(page,/<SearchBox value=\{q\}/);assert.match(page,/PrintListLink list="pharmacy-opening-stock-import"/);
 assert.match(page,/ask<Row>\("POST",BASE,\{fileName:picked\.name,contentBase64:picked\.content\},picked\.commandId\)/,"the command is made when the file is chosen: pressed twice, one sending");
 assert.match(page,/decision:deciding\.accept\?"APPLY":"REFUSE"/);assert.match(page,/href=\{MEDICINES_LIST_PAGE\}/);
 assert.doesNotMatch(page,/style=\{\{|box-shadow|linear-gradient/);assert.doesNotMatch(page,/fetch\(/,"the page speaks to the service through the shared client");
 assert.doesNotMatch(read(WEB+"MedicineOpening.module.css"),/box-shadow|gradient|#[0-9a-fA-F]{3,6}\b/,"flat, colours from the shared tokens");
 const route=read("apps/web/app/workforce/pharmacy/opening-stock/page.tsx");
 assert.match(route,/statuses\.M13/);assert.match(route,/bilingualTitle\("Opening stock of medicines · Medicuria","Stock d’ouverture des médicaments · Medicuria"\)/);
 assert.match(read("apps/web/components/print-lists/lists/pharmacy.ts"),/id:"pharmacy-opening-stock-import"[^\n]*signs:true,carries:\["importId"\]/);
});

test("a batch and place an earlier file loaded is refused by the service and by PostgreSQL, and the page says so",()=>{
 const once=read("services/pharmacy-core/db/migration/V1587__m13_opening_stock_line_loaded_once.sql");
 assert.match(once,/OPENING_STOCK_SAME_LINE_ONCE/);assert.match(service,/"opening_stock_loaded_before"/);assert.match(once,/CREATE TRIGGER opening_imports_once/);
 assert.match(service,/"linesLoadedBefore",c\.linesLoadedBefore\(\)/);assert.match(page,/w\.loadedBefore\(check\.linesLoadedBefore\)/);
});

test("the general stores' page sends medicines to the pharmacy's page",()=>{
 assert.match(storeWords,/medicine_belongs_to_pharmacy:\["Medicines are loaded on the pharmacy’s page\. Remove this line","Les médicaments sont chargés sur la page de la pharmacie\. Retirez cette ligne"\]/);
 assert.match(storeWords,/PHARMACY_OPENING_PAGE="\/workforce\/pharmacy\/opening-stock"/);
 assert.match(read("apps/web/components/stores/opening-stock/OpeningStockPage.tsx"),/r\.errors\.includes\("medicine_belongs_to_pharmacy"\)&&<Link prefetch=\{false\} href=\{PHARMACY_OPENING_PAGE\}>/);
});

test("the module page says what is written and what is not yet proven",()=>{
 const doc=read("docs/spec/05-modules/pharmacy-dispensing.md");
 assert.match(doc,/Opening stock of medicines from Excel/);assert.match(doc,/\/workforce\/pharmacy\/opening-stock/);assert.match(doc,/V1583/);
 assert.match(doc,/OPENING_STOCK/);assert.match(doc,/was not opened in a browser/i);
});
