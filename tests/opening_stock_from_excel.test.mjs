// Owner, 28 December 2026: "Stock will be loaded via Excel. Build a template for them to download and fill and upload."
// And: who may approve is picked among the leaders in the control panel. Source-level: the database, the service, the contract, the settings,
// the web door and the page say the same thing. The database test (OpeningStockPgTest) proves the behaviour on PostgreSQL.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const OPS="services/operations-core/src/main/java/org/medicuria/operations/",WEB="apps/web/components/stores/opening-stock/";
const sql=read("services/operations-core/db/migration/V1870__m22_opening_stock_from_excel.sql"),service=read(OPS+"OpeningStockService.java"),api=read(OPS+"OpeningStockApi.java"),
 fileReader=read(OPS+"domain/OpeningStockFile.java"),ledger=read(OPS+"domain/StockLedger.java"),words=read(WEB+"opening-stock-words.ts"),page=read(WEB+"OpeningStockPage.tsx");
const JOBS=["STORES_MANAGER","FINANCE_MANAGER","HOSPITAL_DIRECTOR","ADMINISTRATOR"];

test("PostgreSQL keeps the file once, the second person and the picked leader, and lets an opening figure in only with its applied file",()=>{
 assert.match(sql,/CREATE TABLE medicuria_operations\.stock_opening_imports\(/);assert.match(sql,/CREATE TABLE medicuria_operations\.stock_opening_import_lines\(/);
 assert.match(sql,/state varchar\(\d+\) NOT NULL[^\n]*CHECK\(state IN\('WAITING','APPLIED','REFUSED'\)\)/);
 assert.match(sql,/CREATE UNIQUE INDEX stock_opening_imports_file_once ON medicuria_operations\.stock_opening_imports\(cell_id,facility_id,file_sha256\) WHERE state<>'REFUSED';/,"one file is applied once");
 assert.match(sql,/UNIQUE\(cell_id,facility_id,uploaded_by,command_id\)/,"a repeated request is the same record");
 // The rule of AGENTS.md section 4: the database check reads the setting stamped on the row.
 assert.match(sql,/state<>'APPLIED' OR decided_by<>uploaded_by OR single_person_allowed/);
 assert.match(sql,/NEW\.single_person_allowed:=medicuria_operations\.hospital_setting\(NEW\.cell_id,NEW\.facility_id,'M22','opening_stock_second_person',1\)=0;/);
 assert.match(sql,/state<>'APPLIED' OR decided_as='UPLOADER' OR decided_as=ANY\(string_to_array\(approver_jobs,','\)\)/,"another person applies only under a picked job");
 assert.match(sql,/setting_key='opening_stock_approvers'\),'STORES_MANAGER,FINANCE_MANAGER'\)/);
 for(const job of JOBS)assert.ok(sql.includes("'"+job+"'"),job+" is a job the database knows");
 assert.match(sql,/'OPENING_BALANCE'/);assert.match(sql,/ADD COLUMN opening_import_id uuid/);
 assert.match(sql,/stock_movements_opening_evidence/);assert.match(sql,/stock_movements_opening_adds/);
 for(const t of ["stock_opening_imports","stock_opening_import_lines"])assert.ok(sql.includes("'"+t+"'"),t+" has forced row-level security");
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/CREATE POLICY operations_scoped_access/);
 assert.match(sql,/GRANT SELECT,INSERT,UPDATE ON medicuria_operations\.stock_opening_imports TO medicuria_operations_runtime;/);
 assert.match(sql,/GRANT SELECT,INSERT ON medicuria_operations\.stock_opening_import_lines TO medicuria_operations_runtime;/,"the lines are never changed or removed");
 assert.doesNotMatch(sql,/GRANT[^;]*DELETE[^;]*stock_opening/);
 assert.match(sql,/m39_attach_cell_write_fence/);
 const undo=read("services/operations-core/db/undo/U1870__m22_opening_stock_from_excel.sql");
 assert.match(undo,/DROP TABLE[^;]*stock_opening_import_lines/);assert.match(undo,/RAISE EXCEPTION/,"the undo stops when a file or an opening movement exists");
});

test("the service checks without writing, applies in one transaction through the ledger, and asks the settings who may",()=>{
 const check=service.slice(service.indexOf("public Map<String, Object> check("),service.indexOf("private Checked checked("));
 assert.match(check,/a\.require\("m22:receive"\)/);assert.doesNotMatch(check,/INSERT|UPDATE|audit\(/,"a check writes nothing");
 const send=service.slice(service.indexOf("public Map<String, Object> send("),service.indexOf("// ---------------------------------------------------------------- 4. the decision"));
 assert.match(send,/a\.require\("m22:receive"\)/);assert.match(send,/a\.require\("m22:reorder"\)/,"creating items needs the right to keep the item list");
 assert.match(send,/file_sha256=\? AND state<>'REFUSED'/);assert.match(send,/opening_file_has_errors/);assert.match(send,/"OPENING_STOCK_SENT"/);
 const decide=service.slice(service.indexOf("public Map<String, Object> decide("),service.indexOf("/** The decision on the row."));
 assert.match(decide,/FOR UPDATE/);assert.match(decide,/if \(own && accept && secondPersonRequired\(a\)\) throw new WorkflowViolation\("self_approval_denied"\)/);
 assert.match(decide,/String job = own \? UPLOADER : approverJob\(a\);\s+if \(job == null\) throw new WorkflowViolation\("capability_denied"\)/);
 assert.match(service,/static final String APPROVERS_SHIPPED = "STORES_MANAGER,FINANCE_MANAGER";/);
 for(const job of JOBS)assert.ok(service.includes('out.add("'+job+'")'),job+" is told by a right of that job");
 const apply=service.slice(service.indexOf("private void apply("),service.indexOf("static String reference("));
 assert.match(apply,/StockControlService\.requireNotFrozen/);assert.match(apply,/StockLedger\.open\(/);assert.match(apply,/opening_stock_no_longer_valid/);
 assert.match(apply,/StockLedger\.Movement\.OPENING_BALANCE/);assert.match(apply,/'INCREASE',l\.unit_cost_minor,l\.import_id/);assert.match(apply,/"OPENING_STOCK_APPLIED"/);
 assert.match(ledger,/case OPENING_BALANCE -> throw new WorkflowViolation\("opening_evidence_required"\)/,"no opening figure through the ordinary path");
 assert.match(ledger,/singlePersonAllowed\|\|!uploadedBy\.equals\(decidedBy\)/);
 // No spreadsheet library: the JDK reads and writes the workbook.
 assert.doesNotMatch(fileReader,/org\.apache\.poi|import com\./);assert.match(fileReader,/java\.util\.zip/);
 for(const refusal of ["opening_file_macros_refused","opening_file_type_refused","opening_file_too_many_rows","opening_file_headings_missing"])assert.ok(fileReader.includes(refusal),refusal);
 assert.match(api,/@RequestMapping\("\/api\/v1\/operations\/M22\/stores\/opening-stock"\)/);assert.match(api,/requireAuthoritativeGrant/);
});

test("the store classes of a file are those of the stores, in both languages; a medicine stays with the pharmacy",()=>{
 const classes=JSON.parse(read("apps/web/lib/stores-stock-classes.json")).classes,guard=read(OPS+"domain/StockClassGuard.java");
 const allowed=[...guard.slice(guard.indexOf("NON_MEDICATION_CLASSES=Set.of("),guard.indexOf(");",guard.indexOf("NON_MEDICATION_CLASSES=Set.of("))).matchAll(/"([A-Z_]+)"/g)].map(m=>m[1]).sort();
 const inService=[...service.slice(service.indexOf("CLASS_WORDS = List.of("),service.indexOf("private static final String CODE")).matchAll(/new String\[\]\{"([A-Z_]+)", "([^"]+)", "([^"]+)"\}/g)]
  .map(m=>[m[1],m[2],JSON.parse('"'+m[3]+'"')]);
 assert.deepEqual(inService.map(c=>c[0]).sort(),allowed,"every class the stores allow, and no other");
 for(const [id,en,fr] of inService){const c=classes.find(x=>x.id===id);assert.ok(c,id);assert.equal(en,c.en);assert.equal(fr,c.fr);}
 assert.match(service,/medicine_belongs_to_pharmacy/);
});

test("every choice is a registered setting with its shipped value, under a topic of the control panel",()=>{
 const registered=JSON.parse(read("registers/facility-settings.d/opening-stock.json")),specs=read(OPS+"FacilitySettings.java");
 const shipped={opening_stock_second_person:1,opening_stock_approvers:"STORES_MANAGER,FINANCE_MANAGER",opening_stock_max_rows:5000,opening_stock_max_file_kb:2048,
  opening_stock_expired_batch_allowed:0,opening_stock_new_location_allowed:0,opening_stock_currency:"XAF"};
 assert.deepEqual(registered.map(r=>r.key).sort(),Object.keys(shipped).sort());
 for(const r of registered){
  assert.equal(r.default,shipped[r.key],r.key);assert.equal(r.module,"M22");assert.equal(r.permission,"m22:configure");
  assert.ok(r.labelEn&&r.labelFr&&r.helpEn&&r.helpFr&&r.basis,r.key+" is explained in English and French");
  assert.ok(service.includes('"'+r.key+'"'),r.key+" is read by the service");
 }
 for(const name of ["SECOND_PERSON","APPROVERS","MAX_ROWS","MAX_KB","EXPIRED_ALLOWED","NEW_LOCATION","CURRENCY"])assert.ok(specs.includes("OpeningStockService."+name),name+" has its form in FacilitySettings");
 assert.match(specs,/SettingSpec\.text\(OpeningStockService\.APPROVERS,[\s\S]{0,400}OpeningStockService\.APPROVERS_SHIPPED,80,OpeningStockService\.APPROVERS_FORM\)/);
 const form=new RegExp("^(?:"+service.match(/APPROVERS_FORM = "([^"]+)"/)[1]+")$");
 for(const ok of ["STORES_MANAGER","STORES_MANAGER,FINANCE_MANAGER","HOSPITAL_DIRECTOR,ADMINISTRATOR,FINANCE_MANAGER,STORES_MANAGER"])assert.match(ok,form);
 for(const bad of ["","STOREKEEPER","STORES_MANAGER,","stores_manager","STORES_MANAGER FINANCE_MANAGER"])assert.doesNotMatch(bad,form);
 assert.ok(sql.includes(service.match(/APPROVERS_FORM = "([^"]+)"/)[1]),"PostgreSQL reads the same form");
 const topic=JSON.parse(read("registers/facility-settings-topics.json"));
 assert.match(JSON.stringify(topic),/opening_stock/);
 const built=read("apps/web/lib/facility-configuration/facility-settings.json");
 for(const key of Object.keys(shipped))assert.ok(built.includes('"'+key+'"'),key+" is in the built list of the control panel");
});

test("the contract names the seven addresses, and the web door lets exactly them through",()=>{
 const paths=JSON.parse(read("contracts/openapi/medicuria-operations-m22-stores-v1.json")).paths,base="/api/v1/operations/M22/stores/opening-stock";
 const routes=Object.entries(paths).filter(([p])=>p.startsWith(base)).flatMap(([p,ms])=>Object.keys(ms).map(m=>m+" "+p.slice(base.length))).sort();
 assert.deepEqual(routes,["get ","get /template","get /{importId}","get /{importId}/lines","post ","post /check","post /{importId}/decision"]);
 assert.deepEqual(Object.keys(paths[base+"/check"].post.requestBody.content["application/json"].schema.properties),["fileName","contentBase64"]);
 assert.deepEqual(Object.keys(paths[base].post.requestBody.content["application/json"].schema.properties),["fileName","contentBase64","commandId"]);
 assert.deepEqual(Object.keys(paths[base+"/{importId}/decision"].post.requestBody.content["application/json"].schema.properties),["accept","note","commandId"]);
 assert.ok(paths[base].post.responses["201"]);assert.match(paths[base+"/{importId}/decision"].post.description,/opening_stock_approvers/);
 const door=read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),slot=door.slice(door.indexOf("// ===== proxy slot M22 begin ====="),door.indexOf("// ===== proxy slot M22 end ====="));
 assert.match(slot,/const m22OpeningFile=\/\^M22\\\/stores\\\/opening-stock\(\?:\\\/check\)\?\$\/;/);
 assert.match(slot,/extraPost\.push\(m22OpeningFile,m22OpeningDecision\);/);
 assert.match(slot,/extraGet\.push\(\/\^M22\\\/stores\\\/opening-stock\(\?:\\\/template\)\?\$\/,new RegExp\("\^M22\/stores\/opening-stock\/"\+uuid\+"\(\?:\/lines\)\?\$"\)\);/);
 assert.match(door,/m22OpeningFile\.test\(path\)\?12\*1048576:/,"a file is larger than an ordinary request");
 assert.match(door,/AbortSignal\.timeout\(m22OpeningSlow\(path\)\?60000:9000\)/,"reading and applying a long file takes longer than a click");
});

test("the page says every answer in English and French, and holds no rule of its own",()=>{
 const section=(name)=>{const at=words.indexOf("export const "+name),end=words.indexOf("\n};",at);return words.slice(at,end);};
 const keys=name=>new Set([...section(name).matchAll(/^ ([a-z_A-Z]+):\[/gm)].map(m=>m[1]));
 const lineWords=keys("LINE_ERRORS"),fileWords=keys("FILE_ERRORS");
 const lineCodes=new Set([...service.matchAll(/e\.add\("([a-z_]+)"/g)].map(m=>m[1]));
 const category=service.match(/\? "(unknown_category)" : "(medicine_belongs_to_pharmacy)"\);/);assert.ok(category);lineCodes.add(category[1]);lineCodes.add(category[2]);
 assert.ok(lineCodes.size>=30,"the line errors were found in the service");
 for(const code of lineCodes)assert.ok(lineWords.has(code),"a sentence for the line error "+code);
 for(const code of new Set([...(service+fileReader).matchAll(/"(opening_[a-z_]+)"/g)].map(m=>m[1]).filter(c=>!c.startsWith("opening_stock_")||/already|valid|unknown/.test(c))))
  assert.ok(fileWords.has(code),"a sentence for the refusal "+code);
 for(const code of ["self_approval_denied","capability_denied","short_reason_required","stock_count_frozen","concurrent_conflict"])assert.ok(fileWords.has(code),code);
 // Each sentence exists twice: ["English","French"], neither empty, and the two differ.
 for(const m of words.matchAll(/^ [a-zA-Z_]+:\["([^"]*)","([^"]*)"\],?$/gm)){assert.ok(m[1].length>3&&m[2].length>3,m[0]);assert.notEqual(m[1],m[2],m[0]);}
 const en=words.slice(words.indexOf(" en:{"),words.indexOf("\n fr:{")),fr=words.slice(words.indexOf("\n fr:{"),words.indexOf("\n};",words.indexOf("\n fr:{")));
 const names=t=>[...t.matchAll(/[,{\n ]([a-zA-Z]+):(?=["(\[])/g)].map(m=>m[1]).sort();
 assert.deepEqual(names(fr),names(en),"the French words are the English words, one for one");
 for(const job of [...JOBS,"UPLOADER"])assert.ok(section("JOBS").includes(" "+job+":["),job);
 assert.match(words,/title:"Opening stock from Excel"/);assert.match(words,/title:"Stock d’ouverture depuis Excel"/);
 assert.match(words,/download:"Download template"/);assert.match(words,/upload:"Upload filled file"/);
 // The page: outlined download, filled upload, the shared table, search as you type, print of the applied file, and only calls to the service.
 assert.match(page,/className=\{cx\("button-secondary",css\.btn\)\}[^\n]*\{w\.download\}/);assert.match(page,/className=\{cx\("button-primary",css\.btn\)\}[^\n]*\{w\.upload\}/);
 assert.match(page,/<Table caption=/);assert.match(page,/<SearchBox value=\{q\}/);assert.match(page,/PrintListLink list="opening-stock-import"/);
 assert.match(page,/BASE\+"\/check",\{method:"POST",body:\{fileName:file\.name,contentBase64:content\}\}/);
 assert.match(page,/commandId:picked\.commandId/,"the command is made when the file is chosen: pressed twice, one sending");
 assert.doesNotMatch(page,/style=\{\{|box-shadow|linear-gradient/);assert.doesNotMatch(page,/fetch\(/,"the page speaks to the service through the shared call");
 const css=read(WEB+"OpeningStock.module.css");assert.doesNotMatch(css,/box-shadow|gradient|#[0-9a-fA-F]{3,6}\b/,"flat, colours from the shared tokens");
 const route=read("apps/web/app/workforce/stores/opening-stock/page.tsx");
 assert.match(route,/guardStockArea\("M22"\)/);assert.match(route,/bilingualTitle\("Opening stock from Excel · Medicuria","Stock d’ouverture depuis Excel · Medicuria"\)/);
 const lists=read("apps/web/components/print-lists/lists/stores.ts"),sheets=read("apps/web/lib/print-lists/stores.ts");
 assert.match(lists,/id:"opening-stock-import"[^\n]*carries:\["importId"\]/);assert.match(sheets,/OPENING_BALANCE:\["Opening stock","Stock d’ouverture"\]/);
});

test("the same list saved again is told, and refused by service and PostgreSQL unless the hospital allows it (V1950)",()=>{
 const once=read("services/operations-core/db/migration/V1950__m22_opening_stock_same_line_once.sql"),old=sql.slice(sql.indexOf("CREATE FUNCTION medicuria_operations.stock_opening_movement_evidence()"));
 assert.match(once,/hospital_setting\(NEW\.cell_id,NEW\.facility_id,'M22','opening_stock_same_line_once',1\)=1/);assert.match(once,/m\.opening_import_id<>NEW\.opening_import_id/);
 for(const kept of old.slice(0,old.indexOf("END $f$;")).split("\n").slice(1))assert.ok(once.includes(kept),"V1950 keeps the rule of V1870: "+kept);
 assert.match(service,/SAME_LINE_ONCE = "opening_stock_same_line_once"/);assert.match(service,/if \(once\) e\.add\("already_loaded"\)/);assert.match(service,/out\.put\("linesLoadedBefore"/);
 const [s]=JSON.parse(read("registers/facility-settings.d/opening-stock-once.json"));
 assert.equal(s.key,"opening_stock_same_line_once");assert.equal(s.default,1);assert.ok(s.labelFr&&s.helpFr);
 assert.match(page,/w\.loadedBefore\(check\.linesLoadedBefore\?\?0\)/);assert.match(page,/r\.loadedBefore===true\?w\.loadedMark/);
});

test("the module page says what is written and what is not yet proven",()=>{
 const doc=read("docs/spec/05-modules/stores.md");
 assert.match(doc,/Opening stock from Excel/);assert.match(doc,/V1870/);assert.match(doc,/opening_stock_approvers/);
});