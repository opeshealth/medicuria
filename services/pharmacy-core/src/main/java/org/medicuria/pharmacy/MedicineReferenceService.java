package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * Hospital medicine reference data and hospital-approved medicine relations (interactions, substitutes) for the drawn Drug detail.
 * Contract: contracts/openapi/medicuria-m13-pharmacy-medicine-reference-v1.yaml. Both stores start empty. A pharmacist proposes an
 * entry with its source (pharmacy.config.propose); a DIFFERENT person approves or rejects it (pharmacy.config.review); the database
 * refuses self-approval too. Approving a new reference version supersedes the active one. Nothing is ever deleted: an entry is retired.
 * Every change writes its audit row and outbox event in the same transaction; every command is idempotent on its Idempotency-Key.
 * The automatic M08 interaction screening is not replaced or switched off by this list: it is reference text for the Drug detail.
 */
@Service
public class MedicineReferenceService {
 public record ProposeReference(List<String> brandNames,String strength,String usualAdultDose,String caution,String reorderLevel,String source,String medicineClass){
  public ProposeReference(List<String> brandNames,String strength,String usualAdultDose,String caution,String reorderLevel,String source){this(brandNames,strength,usualAdultDose,caution,reorderLevel,source,null);}
 }
 public record ProposeRelation(String kind,String otherCode,String severity,String action,String advice,String source){}
 public record Decide(boolean approve,String note){}
 public record Retire(String reason){}
 private static final Set<String> KINDS=Set.of("INTERACTION","SUBSTITUTE"),SEVERITIES=Set.of("MAJOR","MODERATE","MINOR");
 private final Db db;
 private final MedicineList medicines;
 private final SecondPersonService people;
 public MedicineReferenceService(Db db,SecondPersonService people,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines){this.db=db;this.people=people;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);}

 private static String opt(String v,int max){
  if(v==null||v.isBlank())return null;
  if(v.length()>max)throw new Violation("invalid_text");
  return v.strip();
 }

 /**
  * The approved reference (productCode, medicineClass, reorderLevel) by every code of its medicine. Call inside a scope; the medicines list is read
  * before the scope opens. A code that names two medicines keeps only its own reference.
  */
 static Map<String,Map<String,Object>> inForceByCode(Db db,List<MedicineCodes.Entry> list){
  Map<String,Map<String,Object>> newest=new LinkedHashMap<>();
  for(Map<String,Object> r:db.whole("SELECT product_code,medicine_class,reorder_level FROM "+S+"medicine_reference WHERE status='ACTIVE' ORDER BY decided_at DESC NULLS LAST,product_code"))
   newest.putIfAbsent((String)r.get("productCode"),r);
  return MedicineCodes.spread(list,newest);
 }
 /** The medicine group by every code of its medicine, as JSON for jsonb_each_text. Medicines without a group are left out. */
 static String classesByCode(Db db,List<MedicineCodes.Entry> list){
  Map<String,Object> out=new TreeMap<>();
  inForceByCode(db,list).forEach((code,r)->{if(r.get("medicineClass")!=null)out.put(code,r.get("medicineClass"));});
  return db.encode(out);
 }

 // ------------------------------------------------------------------ reads
 /** The medicine's ACTIVE reference, any pending proposal, whether PRODUCT_CONTROL lists it as controlled, its ACTIVE relations, and stock of substitutes. */
 public Map<String,Object> read(Actor a,String productCode){
  a.require(Perm.READ);
  String code=Domain.code(productCode,"invalid_code");
  List<MedicineCodes.Entry> list=medicines.entries(a);
  boolean byName=MedicineCodes.controlledByName(list).contains(code);
  return db.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("productCode",code);
   List<Map<String,Object>> refs=db.rows("SELECT reference_id,array_to_string(brand_names,E'\\n') AS brand_names,strength,usual_adult_dose,caution,reorder_level,medicine_class,source,status,proposed_by,proposed_at,decided_by,decided_at FROM "+S+
    "medicine_reference WHERE product_code=? AND status IN ('ACTIVE','PROPOSED') ORDER BY status",code);
   for(Map<String,Object> r:refs){
    String names=(String)r.remove("brandNames");
    r.put("brandNames",names==null||names.isEmpty()?List.of():List.of(names.split("\n")));
   }
   out.put("reference",refs.stream().filter(r->"ACTIVE".equals(r.get("status"))).findFirst().orElse(null));
   out.put("pending",refs.stream().filter(r->"PROPOSED".equals(r.get("status"))).findFirst().orElse(null));
   List<Map<String,Object>> ctl=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind='PRODUCT_CONTROL' AND status='ACTIVE' AND config_key=?",code);
   out.put("controlled",byName?Boolean.TRUE:ctl.isEmpty()?null:ctl.getFirst().get("body") instanceof Map<?,?> b&&Boolean.TRUE.equals(b.get("controlled")));
   List<Map<String,Object>> rel=db.rows("SELECT relation_id,kind,CASE WHEN product_code=? THEN other_code ELSE product_code END AS other_code,severity,action,advice,source,status,proposed_by,decided_by,decided_at FROM "+S+
    "medicine_relations WHERE (product_code=? OR other_code=?) AND status IN ('ACTIVE','PROPOSED') ORDER BY kind,status,severity",code,code,code);
   List<Map<String,Object>> pairs=new ArrayList<>(),subs=new ArrayList<>();
   for(Map<String,Object> r:rel){
    if("SUBSTITUTE".equals(r.get("kind"))){
     // A batch of the substitute may be kept under any code of that medicine. Its last day no longer counts, by the hospital's date.
     Object inStock=db.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+S+"stock_balances s JOIN "+S+"batches b ON b.cell_id=s.cell_id AND b.facility_id=s.facility_id AND b.batch_id=s.batch_id "+
      "WHERE b.product_code IN (SELECT jsonb_array_elements_text(?::jsonb)) AND b.status='ACTIVE' AND b.expiry_date>? AND s.on_hand>s.reserved)",Boolean.class,
      db.encode(MedicineCodes.match(list,(String)r.get("otherCode")).codes()),db.today());
     r.put("inStock",inStock);subs.add(r);
    }else pairs.add(r);
   }
   out.put("pairs",pairs);out.put("substitutes",subs);
   return out;
  });
 }

 /** The approved reference of every medicine in one read (drawn Drug Information list: usual dose, caution, group), and the approved advice of each pair. */
 public Map<String,Object> active(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->m(
   "references",db.rows("SELECT product_code,strength,usual_adult_dose,caution,reorder_level,medicine_class FROM "+S+"medicine_reference WHERE status='ACTIVE' ORDER BY product_code"),
   "interactions",db.rows("SELECT product_code,other_code,severity,action,advice FROM "+S+"medicine_relations WHERE status='ACTIVE' AND kind='INTERACTION' ORDER BY product_code,other_code")));
 }

 /** Everything waiting for a second person, for the reviewer's list. */
 public Map<String,Object> pending(Actor a){
  people.readsAll(a,SecondPersonService.REFERENCE,Perm.READ);
  return db.scoped(a,()->m(
   "references",db.whole("SELECT reference_id,product_code,strength,usual_adult_dose,caution,reorder_level,medicine_class,source,proposed_by,proposed_at FROM "+S+"medicine_reference WHERE status='PROPOSED' ORDER BY proposed_at"),
   "relations",db.whole("SELECT relation_id,kind,product_code,other_code,severity,action,advice,source,proposed_by,proposed_at FROM "+S+"medicine_relations WHERE status='PROPOSED' ORDER BY proposed_at")));
 }

 // ------------------------------------------------------------------ reference commands
 public Reply proposeReference(Actor a,UUID key,String productCode,ProposeReference b){
  a.require(Perm.CONFIG_PROPOSE);
  String code=Domain.code(productCode,"invalid_code");
  String source=Domain.text(b.source(),3,300,"invalid_text").strip();
  List<String> brands=b.brandNames()==null?List.of():b.brandNames().stream().filter(x->x!=null&&!x.isBlank()).map(String::strip).toList();
  if(brands.size()>20||brands.stream().anyMatch(x->x.length()>120||x.contains("\n")))throw new Violation("invalid_text");
  BigDecimal reorder=b.reorderLevel()==null||b.reorderLevel().isBlank()?null:Domain.qty(b.reorderLevel());
  String strength=opt(b.strength(),120),dose=opt(b.usualAdultDose(),400),caution=opt(b.caution(),600);
  String group=b.medicineClass()==null||b.medicineClass().isBlank()?null:Domain.text(b.medicineClass().strip(),2,80,"invalid_text");
  if(strength==null&&dose==null&&caution==null&&reorder==null&&group==null&&brands.isEmpty())throw new Violation("malformed_request");
  return db.command(a,key,"medicine_reference.propose",List.of(code,b),()->{
   if(db.jdbc.queryForObject("SELECT count(*) FROM "+S+"medicine_reference WHERE product_code=? AND status='PROPOSED'",Long.class,code)>0)throw new Violation("proposal_already_waiting");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"medicine_reference(reference_id,cell_id,facility_id,product_code,brand_names,strength,usual_adult_dose,caution,reorder_level,medicine_class,source,status,proposed_by) "+
    "VALUES (?,?,?,?,CASE WHEN ?='' THEN '{}'::text[] ELSE regexp_split_to_array(?,E'\\n') END,?,?,?,?,?,?,'PROPOSED',?)",
    id,a.cell(),a.facility(),code,String.join("\n",brands),String.join("\n",brands),strength,dose,caution,reorder,group,source,a.id());
   db.audit(a,key,"MEDICINE_REFERENCE",id,"PROPOSED",null,"PROPOSED",m("productCode",code));
   return new Reply(201,m("referenceId",id,"status","PROPOSED"));
  });
 }

 /** Another person (or the same one, where the hospital says one is enough) approves or refuses the facts of a medicine. Approval replaces the version in force. A refusal needs a reason. */
 public Reply decideReference(Actor a,UUID key,UUID id,Decide b){
  people.mayDecide(a,SecondPersonService.REFERENCE,Perm.CONFIG_REVIEW);
  String note=b.note()==null||b.note().isBlank()?null:Domain.text(b.note(),1,400,"invalid_text").strip();
  if(!b.approve()&&note==null)throw new Violation("reason_required");
  var ask=people.ask(a,SecondPersonService.REFERENCE);
  return db.command(a,key,"medicine_reference.decide",List.of(id,b),()->{
   Map<String,Object> r=db.one("SELECT status,proposed_by,product_code FROM "+S+"medicine_reference WHERE reference_id=? FOR UPDATE",id);
   if(!"PROPOSED".equals(r.get("status")))throw new Violation("invalid_transition");
   boolean both=people.check(a,ask,r.get("proposedBy"),"self_approval_denied",()->List.of());
   String to=b.approve()?"ACTIVE":"REJECTED";
   if(b.approve())db.jdbc.update("UPDATE "+S+"medicine_reference SET status='SUPERSEDED',row_version=row_version+1 WHERE product_code=? AND status='ACTIVE'",r.get("productCode"));
   db.jdbc.update("UPDATE "+S+"medicine_reference SET status=?,decided_by=?,decided_at=?,decision_note=?,row_version=row_version+1 WHERE reference_id=?",to,a.id(),db.ts(db.now()),note,id);
   db.audit(a,key,"MEDICINE_REFERENCE",id,b.approve()?"APPROVED":"REJECTED","PROPOSED",to,SecondPersonService.alone(both,m("productCode",r.get("productCode"))));
   return new Reply(200,m("referenceId",id,"status",to));
  });
 }

 // ------------------------------------------------------------------ relation commands
 public Reply proposeRelation(Actor a,UUID key,String productCode,ProposeRelation b){
  a.require(Perm.CONFIG_PROPOSE);
  String code=Domain.code(productCode,"invalid_code"),other=Domain.code(b.otherCode(),"invalid_code");
  if(code.equals(other)||b.kind()==null||!KINDS.contains(b.kind()))throw new Violation("malformed_request");
  boolean interaction="INTERACTION".equals(b.kind());
  if(interaction!=(b.severity()!=null&&SEVERITIES.contains(b.severity())))throw new Violation("malformed_request");
  String source=Domain.text(b.source(),3,300,"invalid_text").strip(),action=opt(b.action(),200),advice=opt(b.advice(),600);
  if(interaction&&action==null)throw new Violation("malformed_request");
  return db.command(a,key,"medicine_relation.propose",List.of(code,b),()->{
   if(db.jdbc.queryForObject("SELECT count(*) FROM "+S+"medicine_relations WHERE kind=? AND status IN ('PROPOSED','ACTIVE') AND least(product_code,other_code)=least(?::text,?::text) AND greatest(product_code,other_code)=greatest(?::text,?::text)",
     Long.class,b.kind(),code,other,code,other)>0)throw new Violation("relation_already_listed");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"medicine_relations(relation_id,cell_id,facility_id,kind,product_code,other_code,severity,action,advice,source,status,proposed_by) VALUES (?,?,?,?,?,?,?,?,?,?,'PROPOSED',?)",
    id,a.cell(),a.facility(),b.kind(),code,other,interaction?b.severity():null,action,advice,source,a.id());
   db.audit(a,key,"MEDICINE_RELATION",id,"PROPOSED",null,"PROPOSED",m("kind",b.kind(),"productCode",code,"otherCode",other));
   return new Reply(201,m("relationId",id,"status","PROPOSED"));
  });
 }

 /** Another person (or the same one, where the hospital says one is enough) approves or refuses a relation between two medicines. A refusal needs a reason. */
 public Reply decideRelation(Actor a,UUID key,UUID id,Decide b){
  people.mayDecide(a,SecondPersonService.REFERENCE,Perm.CONFIG_REVIEW);
  String note=b.note()==null||b.note().isBlank()?null:Domain.text(b.note(),1,400,"invalid_text").strip();
  if(!b.approve()&&note==null)throw new Violation("reason_required");
  var ask=people.ask(a,SecondPersonService.REFERENCE);
  return db.command(a,key,"medicine_relation.decide",List.of(id,b),()->{
   Map<String,Object> r=db.one("SELECT status,proposed_by FROM "+S+"medicine_relations WHERE relation_id=? FOR UPDATE",id);
   if(!"PROPOSED".equals(r.get("status")))throw new Violation("invalid_transition");
   boolean both=people.check(a,ask,r.get("proposedBy"),"self_approval_denied",()->List.of());
   String to=b.approve()?"ACTIVE":"REJECTED";
   db.jdbc.update("UPDATE "+S+"medicine_relations SET status=?,decided_by=?,decided_at=?,decision_note=?,row_version=row_version+1 WHERE relation_id=?",to,a.id(),db.ts(db.now()),note,id);
   db.audit(a,key,"MEDICINE_RELATION",id,b.approve()?"APPROVED":"REJECTED","PROPOSED",to,SecondPersonService.alone(both,m()));
   return new Reply(200,m("relationId",id,"status",to));
  });
 }

 /** Retire an ACTIVE reference or relation: a status change by a reviewer, with a reason. Never a delete. */
 public Reply retire(Actor a,UUID key,String what,UUID id,Retire b){
  a.require(Perm.CONFIG_REVIEW);
  String reason=Domain.text(b.reason(),3,400,"invalid_text").strip();
  boolean ref="reference".equals(what);
  if(!ref&&!"relation".equals(what))throw new Violation("malformed_request");
  String table=ref?"medicine_reference":"medicine_relations",col=ref?"reference_id":"relation_id",type=ref?"MEDICINE_REFERENCE":"MEDICINE_RELATION";
  return db.command(a,key,"medicine_"+what+".retire",List.of(id,b),()->{
   Map<String,Object> r=db.one("SELECT status FROM "+S+table+" WHERE "+col+"=? FOR UPDATE",id);
   if(!"ACTIVE".equals(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+table+" SET status='RETIRED',retired_by=?,retired_at=?,decision_note=?,row_version=row_version+1 WHERE "+col+"=?",a.id(),db.ts(db.now()),reason,id);
   db.audit(a,key,type,id,"RETIRED","ACTIVE","RETIRED",m());
   return new Reply(200,m("id",id,"status","RETIRED"));
  });
 }
}
