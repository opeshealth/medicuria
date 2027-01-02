package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.MedicineCodes.Entry;

/**
 * The opening stock of medicines from an Excel file (owner, 28 December 2026: "Stock will be loaded via Excel. Build a template for them to download
 * and fill and upload."). The template has one line for each medicine of the hospital's approved medicines list (M30), so a person types the batch,
 * the expiry date, the quantity, the cost and the location. A line is matched on its medicine code; a code the approved list does not hold is an
 * error of that line, and no medicine is ever created, changed or removed from a file.
 *
 * The check writes nothing. A file without an error is sent in, then applied by another person. Applying writes, in one transaction, each line
 * through the pharmacy's own register: a RECEIPT in movement_requests asked by the person who sent the file and approved by the person who applies it,
 * and its stock_ledger entry, which alone changes the balance. This is the approval the pharmacy already has for a first stock
 * ({@link StockService#decideMovement}), fed by the file instead of one press for each line; there is no second approval and no second stock book.
 * A second person is needed where the hospital's STOCK rule says so ({@link SecondPersonService#STOCK}), and always for a file that holds a
 * controlled medicine: the controlled medicines register reads those very rows, with the person who applied the file as the second person.
 * Who may apply is the hospital's pick of leader jobs (setting DISPENSING/{@value #APPROVERS}); the database reads the pick itself and stamps it.
 * The same file is applied once (its SHA-256). A batch has no cost in the pharmacy's ledger: the unit cost stays on the lines of the file.
 */
@Service
public class MedicineOpeningService {
 public record FileRequest(String fileName,String contentBase64){}
 /** decision: APPLY or REFUSE, written out so that a body without it is refused and never read as a refusal. */
 public record OpeningDecision(String decision,String note){}

 /** Settings of kind DISPENSING: the leader jobs that may apply a file, the most filled lines and kilobytes of one file, and whether an expired batch is taken. */
 public static final String APPROVERS="OPENING_STOCK_APPROVERS",MAX_ROWS="OPENING_STOCK_MAX_ROWS",MAX_KB="OPENING_STOCK_MAX_KB",EXPIRED_ALLOWED="OPENING_STOCK_EXPIRED_ALLOWED",
  /** On as shipped: a batch and place an earlier applied file loaded is not loaded again. The same workbook saved again has other bytes, so the SHA-256 does not see it. */
  SAME_LINE_ONCE="OPENING_STOCK_SAME_LINE_ONCE";
 /**
  * The short codes of the first pick (V1583), still written and read. Without jobs in the token they are known by the rights a person holds in the
  * pharmacy: the head pharmacist approves stock and reviews the pharmacy's rules; a pharmacist approves stock; the hospital director reads the pharmacy
  * and reviews its rules; the administrator reviews its rules and handles its access requests. Besides them a hospital picks any job of its catalogue
  * by its own code (JOB_...).
  */
 static final List<String> LEADER_JOBS=List.of("HEAD_PHARMACIST","PHARMACIST","HOSPITAL_DIRECTOR","ADMINISTRATOR");
 static final String UPLOADER="UPLOADER";
 /** The reason every line carries in the register. It is built in for the file (V1584): no hospital adds it to its own list, which stays for receipts entered by hand. */
 static final String REASON="OPENING_STOCK";
 private static final int ROWS_SHIPPED=5000,ROWS_MOST=20000,KB_SHIPPED=2048,KB_LEAST=64,KB_MOST=8192;
 /** The lines one answer of the check carries, the ones with an error first, and the lines of one page of a file sent in. */
 private static final int SHOWN=2000,LINES_PAGE=100;

 /** Whether the value of one of the four settings is one the service can use; any other setting passes. */
 static boolean settingFits(String key,Map<String,Object> body){
  return switch(key){
   case APPROVERS->body.get("codes") instanceof List<?> l&&!l.isEmpty()&&new HashSet<>(l).size()==l.size()&&l.stream().allMatch(j->LEADER_JOBS.contains(j)||Jobs.code(j));
   case MAX_ROWS->body.get("count") instanceof Integer n&&n>=1&&n<=ROWS_MOST;
   case MAX_KB->body.get("count") instanceof Integer n&&n>=KB_LEAST&&n<=KB_MOST;
   default->true;
  };
 }
 /** The leader jobs this person holds, by their rights. */
 static Set<String> jobsOf(Actor a){
  Set<String> g=a.grants(),out=new LinkedHashSet<>();
  boolean approves=g.contains(Perm.STOCK_APPROVE),reviews=g.contains(Perm.CONFIG_REVIEW);
  if(approves&&reviews)out.add("HEAD_PHARMACIST");
  if(approves)out.add("PHARMACIST");
  if(!approves&&reviews&&g.contains(Perm.READ))out.add("HOSPITAL_DIRECTOR");
  if(!approves&&reviews&&!g.contains(Perm.READ)&&g.contains(Perm.ADMIN_REQUEST_HANDLE))out.add("ADMINISTRATOR");
  return out;
 }
 /** The code of the job catalogue for a short code. */
 private static String catalogueCode(String job){
  return switch(job){
   case "HEAD_PHARMACIST"->Jobs.HEAD_PHARMACIST;case "PHARMACIST"->Jobs.PHARMACIST;case "HOSPITAL_DIRECTOR"->Jobs.HOSPITAL_DIRECTOR;case "ADMINISTRATOR"->Jobs.IT_ADMINISTRATOR;
   default->job;
  };
 }
 /** The picked job under which this person decides, as the hospital wrote it, or null. */
 private static String jobAs(Actor a,List<String> picked){
  Set<String> held=a.jobs()!=null?a.jobCodes():jobsOf(a).stream().map(MedicineOpeningService::catalogueCode).collect(java.util.stream.Collectors.toSet());
  for(String job:picked)if(held.contains(catalogueCode(job)))return job;
  return null;
 }

 private final Db db;private final MedicineList medicines;private final SecondPersonService people;
 public MedicineOpeningService(Db db,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines,SecondPersonService people){
  this.db=db;this.people=people;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);
 }

 // ---------------------------------------------------------------- settings, inside the scope
 private Map<String,Object> setting(String key){
  var found=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",DispenseService.DISPENSING_KIND,key);
  return found.size()==1?db.map(found.getFirst().get("body")):Map.of();
 }
 private int count(String key,int shipped,int least,int most){return setting(key).get("count") instanceof Integer n&&n>=least&&n<=most?n:shipped;}
 private boolean sameLineOnce(){return !Boolean.FALSE.equals(setting(SAME_LINE_ONCE).get("required"));}
 private boolean expiredAllowed(){return Boolean.TRUE.equals(setting(EXPIRED_ALLOWED).get("required"));}
 /** The pick as the database reads it (V1583 opening_stock_approver_jobs): the same words it stamps on a decided file. */
 private List<String> approverJobs(Actor a){
  String jobs=db.jdbc.queryForObject("SELECT "+S+"opening_stock_approver_jobs(?,?)",String.class,a.cell(),a.facility());
  return jobs==null?List.of():List.of(jobs.split(","));
 }
 private boolean secondPerson(Actor a){
  return !Boolean.FALSE.equals(db.jdbc.queryForObject("SELECT "+S+"second_person_required(?,?,?)",Boolean.class,a.cell(),a.facility(),SecondPersonService.STOCK));
 }
 private void mayRead(Actor a){
  Set<String> g=a.grants();
  if(!g.contains(Perm.READ)&&!g.contains(Perm.STOCK_PROPOSE)&&!g.contains(Perm.STOCK_APPROVE)&&jobsOf(a).isEmpty()&&db.scoped(a,()->jobAs(a,approverJobs(a))==null))throw new Violation("permission_denied");
 }
 /** The approved medicines list, read before a transaction opens. Without it no line can be matched, and nothing is guessed. */
 private List<Entry> medicinesList(Actor a){
  List<Entry> list=medicines.entries(a);
  if(list==null)throw new Violation("medicines_list_unavailable");
  return list;
 }
 private static byte[] bytes(FileRequest b){
  if(b==null||b.fileName()==null||b.contentBase64()==null)throw new Violation("malformed_request");
  try{return Base64.getDecoder().decode(b.contentBase64().strip());}catch(IllegalArgumentException e){throw new Violation("opening_file_unreadable");}
 }
 private static String sha(byte[] file){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(file));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 static String reference(UUID importId){return "MED-"+importId.toString().substring(0,8).toUpperCase(Locale.ROOT);}

 // ---------------------------------------------------------------- the template
 /**
  * The workbook for this hospital: one line for each approved medicine, with the unit the pharmacy already keeps it in. The unit is never derived
  * from the form of the medicine: where the pharmacy holds no batch and no control rule of a medicine, the person types it.
  */
 public Map<String,Object> template(Actor a){
  mayRead(a);
  List<Entry> list=medicinesList(a);
  return db.scoped(a,()->{
   Map<String,String> unitOf=new HashMap<>();
   for(var r:db.rows("SELECT DISTINCT ON (product_code) product_code,unit FROM "+S+"batches ORDER BY product_code,created_at DESC"))unitOf.put((String)r.get("productCode"),(String)r.get("unit"));
   for(var r:db.rows("SELECT config_key,body->>'unit' AS unit FROM "+S+"governed_config_versions WHERE kind='PRODUCT_CONTROL' AND status='ACTIVE'"))
    if(r.get("unit") instanceof String u&&u.matches("^[A-Za-z0-9_.-]{1,20}$"))unitOf.putIfAbsent((String)r.get("configKey"),u);
   Map<String,Integer> approvedWithCode=new HashMap<>();
   for(Entry e:list)if(e.approved())approvedWithCode.merge(e.code(),1,Integer::sum);
   List<MedicineOpeningFile.Medicine> lines=new ArrayList<>();
   for(Entry e:list){
    if(!e.approved())continue;
    String unit="";
    for(String code:MedicineCodes.match(list,e.id()).codes())if(unitOf.containsKey(code)){unit=unitOf.get(code);break;}
    // A product code two approved medicines share does not say which one: such a line carries the id of its entry.
    String code=approvedWithCode.get(e.code())==1?e.code():e.id();
    String name=e.display()==null?e.code():e.display();
    lines.add(new MedicineOpeningFile.Medicine(code,name.length()>300?name.substring(0,300):name,unit));
   }
   lines.sort(Comparator.comparing((MedicineOpeningFile.Medicine x)->x.name().toLowerCase(Locale.ROOT)).thenComparing(MedicineOpeningFile.Medicine::code));
   List<String> units=db.rows("SELECT DISTINCT unit FROM "+S+"batches ORDER BY unit").stream().map(r->(String)r.get("unit")).toList();
   List<String> places=db.rows("SELECT DISTINCT location_code FROM "+S+"stock_balances ORDER BY location_code").stream().map(r->(String)r.get("locationCode")).toList();
   byte[] file=MedicineOpeningFile.template(new MedicineOpeningFile.Lists(lines,units,places,count(MAX_ROWS,ROWS_SHIPPED,1,ROWS_MOST),expiredAllowed()));
   return m("fileName","medicines-opening-stock-template.xlsx","mediaType",MedicineOpeningFile.XLSX_TYPE,"medicines",lines.size(),"contentBase64",Base64.getEncoder().encodeToString(file));
  });
 }

 // ---------------------------------------------------------------- the check
 record Line(int line,String given,String product,String name,String batch,LocalDate expiry,String unit,String location,BigDecimal quantity,BigDecimal unitCost,
  boolean controlled,String note,UUID batchId,boolean newBatch,boolean loadedBefore,List<String> errors){
  Map<String,Object> view(){
   BigDecimal value=quantity!=null&&unitCost!=null?quantity.multiply(unitCost):null;
   return m("line",line,"code",given,"productCode",product,"name",name,"unit",unit,"batch",batch,"expiryDate",expiry==null?null:expiry.toString(),
    "quantity",quantity==null?null:quantity.toPlainString(),"unitCost",unitCost==null?null:unitCost.toPlainString(),"value",value==null?null:value.toPlainString(),
    "location",location,"controlled",controlled,"action",newBatch?"NEW_BATCH":"ADD_TO_BATCH","loadedBefore",loadedBefore,"errors",errors);
  }
 }
 record Checked(String fileName,String sha,List<Line> lines,int notFilled,boolean secondPerson,List<String> approverJobs,Map<String,Object> already){
  int errorLines(){return (int)lines.stream().filter(l->!l.errors().isEmpty()).count();}
  int controlledLines(){return (int)lines.stream().filter(Line::controlled).count();}
  int linesLoadedBefore(){return (int)lines.stream().filter(Line::loadedBefore).count();}
  int newBatches(){return (int)lines.stream().filter(Line::newBatch).map(Line::batchId).filter(Objects::nonNull).distinct().count();}
  BigDecimal totalQuantity(){return lines.stream().map(Line::quantity).filter(Objects::nonNull).reduce(BigDecimal.ZERO,BigDecimal::add);}
  int unvalued(){return (int)lines.stream().filter(l->l.unitCost()==null).count();}
  BigDecimal totalValue(){
   BigDecimal sum=null;
   for(Line l:lines)if(l.quantity()!=null&&l.unitCost()!=null)sum=(sum==null?BigDecimal.ZERO:sum).add(l.quantity().multiply(l.unitCost()));
   return sum;
  }
  /** A file with a controlled medicine always has a second person, whatever the hospital's rule says. */
  boolean needsSecond(){return secondPerson||controlledLines()>0;}
 }
 private static final java.util.regex.Pattern UNIT=java.util.regex.Pattern.compile("^[A-Za-z0-9_.-]{1,20}$"),PLACE=java.util.regex.Pattern.compile("^[A-Z0-9_.-]{1,40}$"),
  CODE=java.util.regex.Pattern.compile("^[A-Z0-9_.-]{1,80}$");

 /** Reads the file and checks every line against the approved medicines list and the batches the pharmacy holds. Writes nothing. Inside the scope. */
 private Checked evaluate(Actor a,String fileName,byte[] file,List<Entry> list){
  int maxKb=count(MAX_KB,KB_SHIPPED,KB_LEAST,KB_MOST),maxRows=count(MAX_ROWS,ROWS_SHIPPED,1,ROWS_MOST);
  if(file.length>maxKb*1024L)throw new Violation("opening_file_too_large",List.of(String.valueOf(maxKb)));
  MedicineOpeningFile.Sheet sheet;
  try{sheet=MedicineOpeningFile.read(file,fileName,maxRows);}
  catch(Violation v){if("opening_file_too_many_rows".equals(v.code()))throw new Violation(v.code(),List.of(String.valueOf(maxRows)));throw v;}
  if(!sheet.missing().isEmpty())throw new Violation("opening_file_headings_missing",sheet.missing());
  if(sheet.rows().isEmpty())throw new Violation("opening_file_empty");
  LocalDate today=db.today();boolean expiredOk=expiredAllowed();
  Map<String,List<Entry>> byCode=new HashMap<>();Map<String,Entry> byId=new HashMap<>();
  for(Entry e:list)if(e.approved()){byCode.computeIfAbsent(e.code(),k->new ArrayList<>()).add(e);byId.put(e.id(),e);}
  // Controlled: a name of the fixed list, or a rule that says so now or said so at any time here, under any code of the medicine.
  Set<String> controlledCodes=new HashSet<>(MedicineCodes.controlledByName(list));
  for(var r:db.rows("SELECT DISTINCT config_key FROM "+S+"governed_config_versions WHERE kind='PRODUCT_CONTROL' AND status IN ('ACTIVE','RETIRED') AND body->>'controlled'='true'"))
   controlledCodes.add((String)r.get("configKey"));
  Map<String,Map<String,Object>> held=new HashMap<>();
  for(var b:db.rows("SELECT batch_id,product_code,batch_no,expiry_date,unit,status FROM "+S+"batches"))held.put(b.get("productCode")+"\n"+b.get("batchNo"),b);
  Set<String> loaded=new HashSet<>();boolean once=sameLineOnce();
  for(var l:db.rows("SELECT DISTINCT l.batch_id,l.location_code FROM "+S+"opening_import_lines l JOIN "+S+"opening_imports i ON i.cell_id=l.cell_id AND i.facility_id=l.facility_id AND i.import_id=l.import_id WHERE i.state='APPLIED'"))
   loaded.add(l.get("batchId")+"\n"+l.get("locationCode"));
  Map<String,MedicineCodes.Match> matches=new HashMap<>();
  Map<String,Line> firstOfBatch=new HashMap<>();
  Set<String> seen=new HashSet<>();
  List<Line> lines=new ArrayList<>(sheet.rows().size());
  for(MedicineOpeningFile.Row r:sheet.rows()){
   List<String> errors=new ArrayList<>();
   String given=r.get("code").toUpperCase(Locale.ROOT),product=null,name=null;
   boolean controlled=false;List<String> codes=List.of();
   if(given.isEmpty())errors.add("code_missing");
   else if(!CODE.matcher(given).matches())errors.add("code_invalid");
   else{
    Entry e=null;
    if(MedicineCodes.isEntryId(given))e=byId.get(given);
    else{
     List<Entry> named=byCode.getOrDefault(given,List.of());
     if(named.size()>1)errors.add("medicine_code_ambiguous");else if(named.size()==1)e=named.getFirst();
    }
    if(e==null){if(errors.isEmpty())errors.add("medicine_not_on_list");}
    else{
     product=e.id();name=e.display();
     MedicineCodes.Match match=matches.computeIfAbsent(product,p->MedicineCodes.match(list,p));
     codes=match.codes();
     // A product code of two medicines cannot be told apart by the register either: such a line counts as controlled, as the database treats it.
     controlled=match.ambiguous()||codes.stream().anyMatch(controlledCodes::contains);
    }
   }
   String unit=r.get("unit");
   if(unit.isEmpty())errors.add("unit_missing");else if(!UNIT.matcher(unit).matches())errors.add("unit_invalid");
   String batch=r.get("batch");
   if(batch.isEmpty())errors.add("batch_missing");else if(batch.length()>60)errors.add("batch_too_long");
   LocalDate expiry=null;
   if(r.get("expiry").isEmpty())errors.add("expiry_missing");
   else{
    expiry=MedicineOpeningFile.date(r.get("expiry"),sheet.date1904());
    if(expiry==null)errors.add("expiry_not_a_date");
    // A batch on its last day is expired, as everywhere in the pharmacy.
    else if(!expiredOk&&!expiry.isAfter(today))errors.add("batch_expired");
   }
   BigDecimal quantity=null;
   if(r.get("quantity").isEmpty())errors.add("quantity_missing");
   else{
    BigDecimal q=MedicineOpeningFile.decimal(r.get("quantity"));
    try{quantity=q==null?null:Domain.qty(q.toPlainString());}catch(Violation v){quantity=null;}
    if(quantity==null)errors.add("quantity_invalid");
   }
   BigDecimal cost=null;
   if(!r.get("unitCost").isEmpty()){
    cost=MedicineOpeningFile.decimal(r.get("unitCost"));
    if(cost==null||cost.signum()<0||cost.scale()>4||cost.precision()-cost.scale()>14){cost=null;errors.add("cost_invalid");}
   }
   String location=r.get("location").toUpperCase(Locale.ROOT);
   if(location.isEmpty())errors.add("location_missing");else if(!PLACE.matcher(location).matches())errors.add("location_invalid");
   String note=r.get("note").isEmpty()?null:r.get("note");
   if(note!=null&&note.length()>300)errors.add("note_too_long");
   UUID batchId=null;boolean newBatch=true,loadedBefore=false;String saved=product;
   if(product!=null&&!batch.isEmpty()&&batch.length()<=60){
    // The same lot already saved under any code of this medicine is that batch: the line adds to it, and says the same date and unit.
    Map<String,Object> known=null;
    for(String code:codes){known=held.get(code+"\n"+batch);if(known!=null)break;}
    if(known!=null){
     newBatch=false;batchId=Db.uuid(known.get("batchId"));saved=(String)known.get("productCode");
     if(expiry!=null&&!expiry.toString().equals(known.get("expiryDate")))errors.add("batch_exists_other_expiry");
     if(!unit.isEmpty()&&!unit.equals(known.get("unit")))errors.add("batch_exists_other_unit");
     if(!"ACTIVE".equals(known.get("status")))errors.add("batch_not_in_use");
     loadedBefore=loaded.contains(batchId+"\n"+location);
     if(loadedBefore&&once)errors.add("loaded_before");
    }else{
     Line first=firstOfBatch.get(product+"\n"+batch);
     if(first==null)batchId=UUID.randomUUID();
     else{
      batchId=first.batchId();
      if(!Objects.equals(first.expiry(),expiry)||!first.unit().equals(unit))errors.add("batch_differs_in_file");
     }
    }
    if(!location.isEmpty()&&!seen.add(product+"\n"+batch+"\n"+location))errors.add("duplicate_line");
   }
   Line line=new Line(r.line(),given,saved,name,batch,expiry,unit,location,quantity,cost,controlled,note,batchId,newBatch,loadedBefore,List.copyOf(errors));
   if(product!=null&&newBatch&&batchId!=null)firstOfBatch.putIfAbsent(product+"\n"+batch,line);
   lines.add(line);
  }
  String sha=sha(file);
  var sent=db.rows("SELECT import_id,state,uploaded_by,uploaded_at FROM "+S+"opening_imports WHERE file_sha256=? AND state<>'REFUSED'",sha);
  Map<String,Object> already=sent.isEmpty()?null:m("importId",sent.getFirst().get("importId"),"reference",reference(Db.uuid(sent.getFirst().get("importId"))),
   "state",sent.getFirst().get("state"),"uploadedBy",sent.getFirst().get("uploadedBy"),"uploadedAt",sent.getFirst().get("uploadedAt"));
  return new Checked(MedicineOpeningFile.cleanName(fileName),sha,lines,sheet.notFilled(),secondPerson(a),approverJobs(a),already);
 }
 /** What the check says: the totals, then the lines, the ones with an error first. Nothing was written. */
 private static Map<String,Object> view(Checked c){
  List<Line> order=new ArrayList<>(c.lines());
  order.sort(Comparator.comparing((Line l)->l.errors().isEmpty()).thenComparingInt(Line::line));
  BigDecimal value=c.totalValue();
  return m("fileName",c.fileName(),"fileSha256",c.sha(),"rowCount",c.lines().size(),"errorLines",c.errorLines(),"notFilled",c.notFilled(),"linesLoadedBefore",c.linesLoadedBefore(),
   "medicines",(int)c.lines().stream().map(Line::product).filter(Objects::nonNull).distinct().count(),"newBatches",c.newBatches(),
   "controlledLines",c.controlledLines(),"totalQuantity",c.totalQuantity().toPlainString(),"totalValue",value==null?null:value.toPlainString(),"unvaluedLines",c.unvalued(),
   "secondPersonRequired",c.needsSecond(),"approverJobs",c.approverJobs(),"reasonCode",REASON,"alreadySent",c.already(),
   "rows",order.stream().limit(SHOWN).map(Line::view).toList(),"rowsShown",Math.min(SHOWN,order.size()));
 }
 /** Checks a file and writes nothing. Needs pharmacy.stock.propose. */
 public Map<String,Object> check(Actor a,FileRequest b){
  a.require(Perm.STOCK_PROPOSE);
  byte[] file=bytes(b);
  List<Entry> list=medicinesList(a);
  return db.scoped(a,()->view(evaluate(a,b.fileName(),file,list)));
 }

 // ---------------------------------------------------------------- sending in, deciding, applying
 private static final String COLUMNS="import_id,file_name,file_sha256,row_count,controlled_lines,new_batches,total_quantity,total_value,unvalued_lines,state,uploaded_by,uploaded_at,"
  +"decided_by,decided_at,decided_as,decision_note,approver_jobs";
 /** One file as the page shows it, with what this reader may do with it. */
 private Map<String,Object> shown(Actor a,Map<String,Object> row,boolean second,List<String> picked){
  Map<String,Object> out=new LinkedHashMap<>(row);
  boolean own=a.id().equals(Db.uuid(row.get("uploadedBy"))),waits="WAITING".equals(row.get("state"));
  int controlled=((Number)row.get("controlledLines")).intValue();
  out.put("reference",reference(Db.uuid(row.get("importId"))));
  out.put("own",own);
  out.put("mayApply",waits&&(own?!second&&controlled==0&&a.grants().contains(Perm.STOCK_PROPOSE):jobAs(a,picked)!=null));
  out.put("mayRefuse",waits&&(own||jobAs(a,picked)!=null));
  return out;
 }
 private Map<String,Object> shown(Actor a,UUID id){
  return shown(a,db.one("SELECT "+COLUMNS+" FROM "+S+"opening_imports WHERE import_id=?",id),secondPerson(a),approverJobs(a));
 }

 /**
  * Sends a checked file in. The file is read and checked again here: what the screen showed is never trusted. Where one person is enough and the
  * file holds no controlled medicine it is applied at once; otherwise it waits for one of the picked leaders. Needs pharmacy.stock.propose.
  */
 public Reply send(Actor a,UUID key,FileRequest b){
  a.require(Perm.STOCK_PROPOSE);
  byte[] file=bytes(b);
  String sha=sha(file),name=MedicineOpeningFile.cleanName(b.fileName());
  List<Entry> list=medicinesList(a);
  var ask=people.ask(a,SecondPersonService.STOCK);
  return db.command(a,key,"opening_stock.send",List.of(sha,name),()->{
   // One file at a time in a hospital: two people cannot send the same file, or the same new batch, side by side.
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,13))::text","m13|opening-stock|"+a.cell()+"|"+a.facility());
   Checked c=evaluate(a,b.fileName(),file,list);
   if(c.already()!=null){
    Map<String,Object> out=shown(a,Db.uuid(c.already().get("importId")));out.put("alreadySent",true);
    return new Reply(200,out);
   }
   if(c.errorLines()>0)throw new Violation("opening_file_has_errors",List.of(String.valueOf(c.errorLines())));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"opening_imports(import_id,cell_id,facility_id,file_name,file_sha256,row_count,controlled_lines,new_batches,total_quantity,total_value,unvalued_lines,state,uploaded_by,command_id) "
    +"VALUES (?,?,?,?,?,?,?,?,?,?,?,'WAITING',?,?)",id,a.cell(),a.facility(),c.fileName().isEmpty()?"file":c.fileName(),sha,c.lines().size(),c.controlledLines(),c.newBatches(),
    c.totalQuantity(),c.totalValue(),c.unvalued(),a.id(),key);
   // Every line in one batch of inserts: one round trip for the file, not one for each line.
   List<Object[]> rows=new ArrayList<>(c.lines().size());
   for(Line l:c.lines())rows.add(new Object[]{a.cell(),a.facility(),id,l.line(),l.given(),l.product(),l.name()==null?null:(l.name().length()>300?l.name().substring(0,300):l.name()),
    l.batch(),java.sql.Date.valueOf(l.expiry()),l.unit(),l.location(),l.quantity(),l.unitCost(),l.controlled(),l.note(),l.batchId(),l.newBatch(),UUID.randomUUID()});
   db.jdbc.batchUpdate("INSERT INTO "+S+"opening_import_lines(cell_id,facility_id,import_id,line_no,given_code,product_code,medicine_name,batch_no,expiry_date,unit,location_code,quantity,unit_cost,"
    +"controlled,note,batch_id,new_batch,movement_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",rows);
   Map<String,Object> details=m("reference",reference(id),"fileSha256",sha,"rows",c.lines().size(),"controlledLines",c.controlledLines(),"totalQuantity",c.totalQuantity().toPlainString());
   if(c.needsSecond()){
    db.audit(a,key,"OPENING_STOCK",id,"SENT",null,"WAITING",details);
    return new Reply(201,shown(a,id));
   }
   apply(a,key,id,ask,a.id(),UPLOADER,null,details);
   return new Reply(201,shown(a,id));
  });
 }

 /**
  * A leader the hospital picked applies or refuses a file somebody else sent in; the person who sent it may take it back, and applies it only
  * where one person is enough and no medicine of the file is controlled. A refusal by a leader carries its reason.
  */
 public Reply decide(Actor a,UUID key,UUID id,OpeningDecision b){
  mayRead(a);
  if(!"APPLY".equals(b.decision())&&!"REFUSE".equals(b.decision()))throw new Violation("malformed_request");
  boolean accept="APPLY".equals(b.decision());
  String note=b.note()==null||b.note().isBlank()?null:Domain.text(b.note(),1,500,"invalid_text").strip();
  var ask=people.ask(a,SecondPersonService.STOCK);
  return db.command(a,key,"opening_stock.decide",List.of(id,b),()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,13))::text","m13|opening-stock|"+a.cell()+"|"+a.facility());
   Map<String,Object> row=db.one("SELECT state,uploaded_by,row_count,controlled_lines,total_quantity,file_sha256 FROM "+S+"opening_imports WHERE import_id=? FOR UPDATE",id);
   if(!"WAITING".equals(row.get("state")))throw new Violation("invalid_transition");
   UUID sender=Db.uuid(row.get("uploadedBy"));
   boolean own=a.id().equals(sender);
   String as=own?UPLOADER:jobAs(a,approverJobs(a));
   if(as==null)throw new Violation("permission_denied");
   Map<String,Object> details=m("reference",reference(id),"fileSha256",row.get("fileSha256"),"rows",row.get("rowCount"),"controlledLines",row.get("controlledLines"),"totalQuantity",row.get("totalQuantity"));
   if(!accept){
    if(!own&&(note==null||note.length()<5))throw new Violation("refusal_reason_required");
    db.jdbc.update("UPDATE "+S+"opening_imports SET state='REFUSED',decided_by=?,decided_at=?,decided_as=?,decision_note=? WHERE import_id=?",a.id(),db.ts(db.now()),as,note,id);
    details.put("decidedAs",as);
    db.audit(a,key,"OPENING_STOCK",id,"REFUSED","WAITING","REFUSED",details);
    return new Reply(200,shown(a,id));
   }
   if(own)a.require(Perm.STOCK_PROPOSE);
   apply(a,key,id,ask,sender,as,note,details);
   return new Reply(200,shown(a,id));
  });
 }

 /**
  * Writes the file into the pharmacy's register, in this one transaction: the new batches, one RECEIPT request for each line asked by the sender
  * and approved by this person, and the ledger entry of each, whose trigger changes the balance. Five statements for the whole file, whatever its
  * length: nothing is sent line by line. The checks of the register apply to every row; the database refuses one person doing both steps unless
  * the hospital's rule allows it and the medicine is not controlled.
  */
 private void apply(Actor a,UUID key,UUID id,SecondPersonService.Ask ask,UUID sender,String as,String note,Map<String,Object> details){
  // Since the check: a batch of the file was registered by hand, or a batch it adds to was recalled or put in quarantine. Nothing is guessed.
  Integer changed=db.jdbc.queryForObject("SELECT count(*)::int FROM "+S+"opening_import_lines l WHERE l.import_id=? AND ("
   +"(l.new_batch AND EXISTS(SELECT 1 FROM "+S+"batches b WHERE b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.product_code=l.product_code AND b.batch_no=l.batch_no)) OR "
   +"(NOT l.new_batch AND NOT EXISTS(SELECT 1 FROM "+S+"batches b WHERE b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.batch_id=l.batch_id AND b.status='ACTIVE')))",Integer.class,id);
  if(changed!=null&&changed>0)throw new Violation("opening_stock_changed_since_check",List.of(String.valueOf(changed)));
  // Another file may have loaded the same batch and place while this one waited (V1587 refuses it too).
  if(sameLineOnce()){
   // One pass over the lines. Asked line by line, 5,000 lines took over a minute: a file just sent in has no statistics, and the database compared every line with every other.
   Integer before=db.jdbc.queryForObject("SELECT count(*)::int FROM (SELECT 1 FROM "+S+"opening_import_lines l JOIN "+S+"opening_imports i ON i.cell_id=l.cell_id AND i.facility_id=l.facility_id AND i.import_id=l.import_id "
    +"WHERE i.state='APPLIED' OR l.import_id=? GROUP BY l.cell_id,l.facility_id,l.batch_id,l.location_code HAVING bool_or(l.import_id=?) AND bool_or(l.import_id<>?)) twice",Integer.class,id,id,id);
   if(before!=null&&before>0)throw new Violation("opening_stock_loaded_before",List.of(String.valueOf(before)));
  }
  boolean alone=false;
  if(a.id().equals(sender)){
   Set<String> products=new TreeSet<>();
   for(var r:db.rows("SELECT DISTINCT product_code FROM "+S+"opening_import_lines WHERE import_id=?",id))products.add((String)r.get("productCode"));
   alone=people.checkProducts(a,ask,sender,"approver_must_be_independent",products);
  }
  var at=db.ts(db.now());
  String ref=reference(id);
  db.jdbc.update("UPDATE "+S+"opening_imports SET state='APPLIED',decided_by=?,decided_at=?,decided_as=?,decision_note=? WHERE import_id=?",a.id(),at,as,note,id);
  db.jdbc.update("INSERT INTO "+S+"batches(batch_id,cell_id,facility_id,product_code,batch_no,expiry_date,unit,created_by) "
   +"SELECT DISTINCT ON (l.batch_id) l.batch_id,l.cell_id,l.facility_id,l.product_code,l.batch_no,l.expiry_date,l.unit,? FROM "+S+"opening_import_lines l WHERE l.import_id=? AND l.new_batch ORDER BY l.batch_id,l.line_no",sender,id);
  counted("BATCHES");
  db.jdbc.update("INSERT INTO "+S+"movement_requests(movement_id,cell_id,facility_id,movement_type,batch_id,location_code,quantity,source_ref,reason_code,reason_config_id,status,proposed_by) "
   +"SELECT l.movement_id,l.cell_id,l.facility_id,'RECEIPT',l.batch_id,l.location_code,l.quantity,?||' line '||l.line_no,?,NULL,'PROPOSED',? FROM "+S+"opening_import_lines l WHERE l.import_id=?",
   "OPENING "+ref,REASON,sender,id);
  counted("MOVEMENTS");
  db.jdbc.update("UPDATE "+S+"movement_requests r SET status='APPROVED',decided_by=?,decided_at=?,decision_note=?,row_version=r.row_version+1 "
   +"FROM "+S+"opening_import_lines l WHERE l.import_id=? AND r.cell_id=l.cell_id AND r.facility_id=l.facility_id AND r.movement_id=l.movement_id",a.id(),at,"Opening stock "+ref,id);
  db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,movement_id,actor_id) "
   +"SELECT gen_random_uuid(),l.cell_id,l.facility_id,l.batch_id,l.location_code,'RECEIPT',l.quantity,0,l.movement_id,? FROM "+S+"opening_import_lines l WHERE l.import_id=?",a.id(),id);
  details.put("decidedAs",as);
  db.audit(a,key,"OPENING_STOCK",id,"APPLIED","WAITING","APPLIED",SecondPersonService.alone(alone,details));
 }

 /**
  * Has the database count a table again after this file filled it. On a hospital's first file these tables were empty a moment ago: without fresh
  * counts the checks of each line pick an index that reads every batch of the hospital, and a file of thousands of lines takes minutes.
  */
 private void counted(String what){db.jdbc.query("SELECT "+S+"opening_stock_count_again(?)",rs->{},what);}

 // ---------------------------------------------------------------- reads
 /** The files sent in, newest first, with who may apply and whether this reader may send one in. */
 public Map<String,Object> list(Actor a){
  mayRead(a);
  return db.scoped(a,()->{
   boolean second=secondPerson(a);List<String> picked=approverJobs(a);
   List<Map<String,Object>> items=db.rows("SELECT "+COLUMNS+" FROM "+S+"opening_imports ORDER BY uploaded_at DESC LIMIT 100").stream().map(r->shown(a,r,second,picked)).toList();
   return m("items",items,"mayUpload",a.grants().contains(Perm.STOCK_PROPOSE),"secondPersonRequired",second,"approverJobs",picked,"leaderJobs",LEADER_JOBS,"reasonCode",REASON);
  });
 }
 public Map<String,Object> one(Actor a,UUID id){
  mayRead(a);
  return db.scoped(a,()->shown(a,id));
 }
 /** The lines of one file, a hundred at a time, in the order of the file. offset is the number of lines before the first one wanted. */
 public Map<String,Object> lines(Actor a,UUID id,int offset){
  mayRead(a);
  if(offset<0||offset>ROWS_MOST)throw new Violation("malformed_request");
  return db.scoped(a,()->{
   Map<String,Object> file=shown(a,id);
   List<Map<String,Object>> rows=db.rows("SELECT line_no AS line,given_code AS code,product_code,medicine_name AS name,batch_no AS batch,expiry_date,unit,location_code AS location,quantity,unit_cost,"
    +"quantity*unit_cost AS value,controlled,new_batch,batch_id,movement_id FROM "+S+"opening_import_lines WHERE import_id=? ORDER BY line_no LIMIT ? OFFSET ?",id,LINES_PAGE,offset);
   return m("file",file,"offset",offset,"pageSize",LINES_PAGE,"rows",rows);
  });
 }
 /** Every line of an applied file, for its printed list. Refuses above 10,000 lines instead of cutting. */
 public Map<String,Object> printed(Actor a,UUID id){
  mayRead(a);
  return db.scoped(a,()->{
   Map<String,Object> file=shown(a,id);
   List<Map<String,Object>> rows=db.whole("SELECT line_no AS line,given_code AS code,medicine_name AS name,batch_no AS batch,expiry_date,unit,location_code AS location,quantity,unit_cost,"
    +"quantity*unit_cost AS value,controlled FROM "+S+"opening_import_lines WHERE import_id=? ORDER BY line_no",id);
   return m("file",file,"rows",rows);
  });
 }
}
