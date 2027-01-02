package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * Governed configuration (maker-checker, versioned, immutable once proposed, EMPTY by default). This is where controlled-medicine rules, dispensing limits, reason codes,
 * recipient and preparation checks and timers come from; none are shipped. The service validates only the shape of a body, never the clinical correctness of its values.
 */
@Service
public class ConfigService {
 public record Propose(String key,Map<String,Object> body,String sourceCitation){}
 public record Review(boolean approve,String note){}
 private static final Set<String> KINDS=Set.of("PRODUCT_CONTROL","MOVEMENT_REASONS","RECIPIENT_CHECKS","PREPARATION_CHECKS","RELEASE_TIMING","COUNT_REASONS",StatisticsService.LISTS_KIND,DispenseService.DISPENSING_KIND);
 /** The only lists of kind STATISTICS (V008), read by {@link StatisticsService}: product codes of tracer medicines, and adjustment reason codes that are losses. */
 static final Set<String> STATISTICS_KEYS=Set.of(StatisticsService.TRACER_MEDICINES,StatisticsService.LOSS_REASONS,StatisticsService.RELEASE_WAIT_HOURS,StatisticsService.MOVEMENT_WAIT_HOURS);
 private static final int MAX_STATISTICS_CODES=200;
 private final Db db;
 private final MedicineList medicines;
 private final SecondPersonService people;
 private final PickedJobHolders holders;
 public ConfigService(Db db,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines,SecondPersonService people,org.springframework.beans.factory.ObjectProvider<PickedJobHolders> holders){
  this.people=people;this.db=db;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);this.holders=holders.getIfAvailable(()->PickedJobHolders.NONE);
 }

 /**
  * A medicine whose name is on the fixed controlled list ({@link ControlledNames}) is never written as "not controlled", by a person or by an import. A
  * rule already in force stays as it is: the counter treats the medicine as controlled anyway. An unread list refuses "not controlled": its name is unknown.
  */
 private void controlledNames(List<MedicineCodes.Entry> list,String product,Map<String,Object> body){
  if(Boolean.TRUE.equals(body.get("controlled")))return;
  if(list==null){if(medicines.connected())throw new Violation("medicines_list_unavailable");return;}
  if(MedicineCodes.controlledByName(list).contains(product))throw new Violation("controlled_by_name",List.of(product));
 }

 /** Refuses a body that does not have exactly the shape of its kind. A controlled medicine without a witness is refused here and by the database. */
 static void validate(String kind,Map<String,Object> body){
  if(body==null)throw new Violation("invalid_configuration");
  switch(kind){
   case "PRODUCT_CONTROL"->{
    if(!body.keySet().equals(Set.of("controlled","witnessRequired","maxDispenseQuantity","unit"))
      ||!(body.get("controlled") instanceof Boolean)||!(body.get("witnessRequired") instanceof Boolean)
      ||!(body.get("maxDispenseQuantity") instanceof String q)||!(body.get("unit") instanceof String u)||u.isBlank())throw new Violation("invalid_configuration");
    try{Domain.qty(q);}catch(Violation e){throw new Violation("invalid_configuration");}
    // A controlled medicine always has a witness: never a setting. The database refuses the same (V568).
    if(Boolean.TRUE.equals(body.get("controlled"))&&!Boolean.TRUE.equals(body.get("witnessRequired")))throw new Violation("controlled_needs_witness");
   }
   case "STATISTICS"->{
    // RELEASE_WAIT_HOURS and MOVEMENT_WAIT_HOURS (body {"hours":1..720}) is the hospital's own "stuck in release" time for the data-quality count; the lists carry codes.
    if(body.keySet().equals(Set.of("hours"))){if(!(body.get("hours") instanceof Integer h)||h<1||h>720)throw new Violation("invalid_configuration");return;}
    if(!body.keySet().equals(Set.of("codes"))||!(body.get("codes") instanceof List<?> l)||l.isEmpty()||l.size()>MAX_STATISTICS_CODES)throw new Violation("invalid_configuration");
    Set<String> seen=new HashSet<>();
    for(Object c:l)if(!(c instanceof String s)||!seen.add(Domain.code(s,"invalid_configuration")))throw new Violation("invalid_configuration");
   }
   case "DISPENSING"->{
    // PRESCRIPTION_GROUP_MINUTES takes {"minutes":0..1440}; 0 gives every medicine its own number.
    if(body.keySet().equals(Set.of("minutes"))){if(!(body.get("minutes") instanceof Integer n)||n<0||n>1440)throw new Violation("invalid_configuration");return;}
    // MEDICINE_EXPIRY_WARNING_DAYS takes {"days":1..730}.
    if(body.keySet().equals(Set.of("days"))){if(!(body.get("days") instanceof Integer d)||d<1||d>730)throw new Violation("invalid_configuration");return;}
    // OPENING_STOCK_MAX_ROWS, OPENING_STOCK_MAX_KB, COUNTER_SALE_MAX_QUANTITY, COUNTER_SALE_EXPIRY_HOURS and COUNTER_SALE_RETURN_DAYS take {"count":n}; each has its own bounds (settingFits of its service, checked with the key in propose).
    if(body.keySet().equals(Set.of("count"))){if(!(body.get("count") instanceof Integer))throw new Violation("invalid_configuration");return;}
    // PARTIAL_REASON_REQUIRED, COUNSELLING_BLOCKS_HANDOVER and TECHNICIAN_MAY_DISPENSE take {"required":true|false}; PARTIAL_REASONS takes {"codes":[...]} (checked with the key in propose).
    if(body.keySet().equals(Set.of("required"))){if(!(body.get("required") instanceof Boolean))throw new Violation("invalid_configuration");return;}
    // An empty list is a choice for a few keys only (emptyFits, checked with the key in propose).
    if(!body.keySet().equals(Set.of("codes"))||!(body.get("codes") instanceof List<?> l)||l.size()>64)throw new Violation("invalid_configuration");
    for(Object c:l)if(!(c instanceof String s)||s.length()>40)throw new Violation("invalid_configuration");else Domain.code(s,"invalid_configuration");
    // SECOND_CHECK_SCOPE takes {"codes":["CONTROLLED"]} or {"codes":["ALL"]} (checked with the key in propose). There is no "none": a controlled medicine always needs two people.
   }
   case "RELEASE_TIMING"->{
    if(!body.keySet().equals(Set.of("unconfirmedExceptionSeconds","escalationSeconds"))
      ||!(body.get("unconfirmedExceptionSeconds") instanceof Integer a)||a<1||!(body.get("escalationSeconds") instanceof Integer b)||b<1)throw new Violation("invalid_configuration");
   }
   default->{
    if(!body.keySet().equals(Set.of("codes"))||!(body.get("codes") instanceof List<?> l)||l.isEmpty()||l.size()>64)throw new Violation("invalid_configuration");
    for(Object c:l)if(!(c instanceof String s))throw new Violation("invalid_configuration");else Domain.code(s,"invalid_configuration");
   }
  }
 }
 /** The picks of jobs that may be emptied: nobody picked means whoever holds the approving right, and for a return the jobs that sell. Any other list needs an entry. */
 private static boolean emptyFits(String key){return SecondPersonService.jobsKey(key)||CounterSaleService.RETURNERS.equals(key);}
 /** The one field the body of each DISPENSING key carries; an unknown key is refused. */
 private static String dispensingShape(String key){
  return switch(key){
   case DispenseService.PARTIAL_REASON_REQUIRED,DispenseService.COUNSELLING_BLOCKS_HANDOVER,DispenseService.TECHNICIAN_MAY_DISPENSE,DispenseService.MEDICINES_WAIT_FOR_PAYMENT->"required";
   case DispenseService.PRESCRIPTION_GROUP_MINUTES->"minutes";
   // Opening stock from Excel: OPENING_STOCK_MAX_ROWS, OPENING_STOCK_MAX_KB, OPENING_STOCK_EXPIRED_ALLOWED and OPENING_STOCK_APPROVERS (codes of leader jobs).
   case MedicineOpeningService.MAX_ROWS,MedicineOpeningService.MAX_KB->"count";
   case MedicineOpeningService.EXPIRED_ALLOWED,MedicineOpeningService.SAME_LINE_ONCE->"required";
   case MedicineOpeningService.APPROVERS->"codes";
   // Sale without a prescription.
   case CounterSaleService.ON,CounterSaleService.PAY_FIRST,CounterSaleService.NAME_REQUIRED,CounterSaleService.MARK_SECOND_PERSON,CounterSaleService.RETURNS_ON->"required";
   case CounterSaleService.MAX_QUANTITY,CounterSaleService.EXPIRY_HOURS,CounterSaleService.RETURN_DAYS->"count";
   case CounterSaleService.SELLERS,CounterSaleService.MARKERS,CounterSaleService.RETURNERS->"codes";
   case DispenseService.MEDICINE_EXPIRY_WARNING_DAYS->"days";
   case DispenseService.PARTIAL_REASONS_KEY,DispenseService.SECOND_CHECK_SCOPE,DispenseService.COUNSELLING_REQUIRED_FOR,
    DispenseService.SUBSTITUTION_SECOND_PERSON,DispenseService.RECIPIENT_NAME_REQUIRED,SupplyService.NOT_SUPPLIED_REASONS,StockService.QUARANTINE_PLACES,StockService.RETURN_DEFAULT->"codes";
   default->{if(SecondPersonService.jobsKey(key))yield "codes";throw new Violation("invalid_code");}
  };
 }
 /** The DISPENSING settings that carry exactly one of a few known words. */
 private static final Map<String,Set<String>> ONE_OF=Map.of(DispenseService.SUBSTITUTION_SECOND_PERSON,DispenseService.SUBSTITUTION_RULES,
  DispenseService.RECIPIENT_NAME_REQUIRED,DispenseService.RECIPIENT_NAME_RULES,StockService.RETURN_DEFAULT,StockService.RETURN_OUTCOMES);
 /** Some settings take exactly one code out of a fixed list; any other setting passes. */
 private static boolean oneOf(String key,Object codes){
  Set<String> known=ONE_OF.get(key);
  return known==null||codes instanceof List<?> l&&l.size()==1&&known.contains(String.valueOf(l.getFirst()));
 }
 /** Known cases only, and NONE stands alone. */
 private static boolean counsellingCases(Object codes){
  return codes instanceof List<?> l&&DispenseService.COUNSELLING_CASES.containsAll(l)&&(!l.contains("NONE")||l.size()==1);
 }
 private static String kind(String kind){if(!KINDS.contains(kind))throw new Violation("not_found");return kind;}

 /** Proposes a new version of a pharmacy rule, with its source. It is not used before another person activates it. Needs CONFIG_PROPOSE. */
 public Reply propose(Actor a,UUID key,String kind,Propose b){
  a.require(Perm.CONFIG_PROPOSE);kind(kind);validate(kind,b.body());
  String ck=Domain.code(b.key(),"invalid_code");
  if(StatisticsService.LISTS_KIND.equals(kind)&&!STATISTICS_KEYS.contains(ck))throw new Violation("invalid_code");
  // The wait time and the lists are different shapes under one kind: each key takes only its own shape.
  if(DispenseService.DISPENSING_KIND.equals(kind)&&!b.body().containsKey(dispensingShape(ck)))throw new Violation("invalid_code");
  if(DispenseService.SECOND_CHECK_SCOPE.equals(ck)&&DispenseService.DISPENSING_KIND.equals(kind)&&!(b.body().get("codes") instanceof List<?> scope&&scope.size()==1&&DispenseService.SECOND_CHECK_SCOPES.contains(String.valueOf(scope.getFirst()))))throw new Violation("invalid_configuration");
  if(DispenseService.DISPENSING_KIND.equals(kind)&&b.body().get("codes") instanceof List<?> none&&none.isEmpty()&&!emptyFits(ck))throw new Violation("invalid_configuration");
  if(DispenseService.DISPENSING_KIND.equals(kind)&&!oneOf(ck,b.body().get("codes")))throw new Violation("invalid_configuration");
  if(DispenseService.DISPENSING_KIND.equals(kind)&&!(MedicineOpeningService.settingFits(ck,b.body())&&CounterSaleService.settingFits(ck,b.body())&&(!SecondPersonService.jobsKey(ck)||b.body().get("codes") instanceof List<?> picks&&(picks.isEmpty()||Domain.Jobs.pick(picks)))))throw new Violation("invalid_configuration");
  if(DispenseService.COUNSELLING_REQUIRED_FOR.equals(ck)&&DispenseService.DISPENSING_KIND.equals(kind)&&!counsellingCases(b.body().get("codes")))throw new Violation("invalid_configuration");
  if(StatisticsService.LISTS_KIND.equals(kind)&&(StatisticsService.RELEASE_WAIT_HOURS.equals(ck)||StatisticsService.MOVEMENT_WAIT_HOURS.equals(ck))!=b.body().containsKey("hours"))throw new Violation("invalid_configuration");
  Domain.text(b.sourceCitation(),3,400,"invalid_text");
  if("PRODUCT_CONTROL".equals(kind))controlledNames(medicines.entries(a),ck,b.body());
  String nobody=holders.refusal(a,kind,ck,b.body().get("codes")); // read with no transaction open, refused below so that an answered command is answered again
  return db.command(a,key,"config.propose."+kind,b,()->{
   if(!nobody.isEmpty())throw new Violation(nobody);
   UUID id=UUID.randomUUID();
   String body=db.encode(new TreeMap<>(b.body()));
   Integer v=db.jdbc.queryForObject("SELECT coalesce(max(version),0)+1 FROM "+S+"governed_config_versions WHERE kind=? AND config_key=?",Integer.class,kind,ck);
   db.jdbc.update("INSERT INTO "+S+"governed_config_versions(config_id,cell_id,facility_id,kind,config_key,version,body,body_sha,source_citation,status,proposed_by) VALUES (?,?,?,?,?,?,?::jsonb,?,?,'PROPOSED',?)",
    id,a.cell(),a.facility(),kind,ck,v,body,Db.sha(body),b.sourceCitation(),a.id());
   db.audit(a,key,"CONFIG",id,"PROPOSED",null,"PROPOSED",m("kind",kind,"key",ck,"version",v));
   return new Reply(201,m("configId",id,"version",v,"status","PROPOSED"));
  });
 }

 /**
  * Another person activates or refuses a proposal. Activation retires the version in force in the same transaction, so one version is in force at a
  * time.
  */
 public Reply review(Actor a,UUID key,UUID id,Review b){
  people.mayDecide(a,SecondPersonService.SETTINGS,Perm.CONFIG_REVIEW);
  List<MedicineCodes.Entry> list=b.approve()?medicines.entries(a):null; // read with no transaction open
  var ask=people.ask(a,SecondPersonService.SETTINGS);
  return db.command(a,key,"config.review",b,()->{
   Map<String,Object> c=db.one("SELECT kind,config_key,body,proposed_by,status FROM "+S+"governed_config_versions WHERE config_id=? FOR UPDATE",id);
   boolean both=people.checkRule(a,ask,c.get("proposedBy"),(String)c.get("kind"),(String)c.get("configKey"));
   if(!"PROPOSED".equals(c.get("status")))throw new Violation("invalid_transition");
   // A rule proposed before the witness was fixed for controlled medicines: it can be refused, never put into use.
   if(b.approve()&&"PRODUCT_CONTROL".equals(c.get("kind"))){
    Map<String,Object> body=db.map(c.get("body"));
    validate("PRODUCT_CONTROL",body);controlledNames(list,(String)c.get("configKey"),body);
   }
   String to=b.approve()?"ACTIVE":"REJECTED";
   if(!b.approve())Domain.text(b.note(),3,400,"invalid_text");
   if(b.approve())db.jdbc.update("UPDATE "+S+"governed_config_versions o SET status='RETIRED',retired_by=?,retired_at=?,row_version=o.row_version+1 FROM "+S+"governed_config_versions n "+
    "WHERE n.config_id=? AND o.kind=n.kind AND o.config_key=n.config_key AND o.status='ACTIVE' AND o.cell_id=n.cell_id AND o.facility_id=n.facility_id",a.id(),db.ts(db.now()),id);
   db.jdbc.update("UPDATE "+S+"governed_config_versions SET status=?,reviewed_by=?,reviewed_at=?,review_note=?,row_version=row_version+1 WHERE config_id=?",to,a.id(),db.ts(db.now()),b.note(),id);
   db.audit(a,key,"CONFIG",id,b.approve()?"ACTIVATED":"REJECTED","PROPOSED",to,SecondPersonService.alone(both,m()));
   return new Reply(200,m("configId",id,"status",to));
  });
 }

 /**
  * Takes the active version out of use. What depended on it is then not configured. Needs CONFIG_REVIEW. The rule of a controlled medicine is taken out of
  * use by two people, always: the first call writes the request (202), the call of another person does it. The database checks the same.
  */
 public Reply retire(Actor a,UUID key,UUID id){
  people.mayDecide(a,SecondPersonService.SETTINGS,Perm.CONFIG_REVIEW);
  return db.command(a,key,"config.retire",id,()->{
   Map<String,Object> c=db.one("SELECT status,kind='PRODUCT_CONTROL' AND body->>'controlled'='true' AS two FROM "+S+"governed_config_versions WHERE config_id=? FOR UPDATE",id);
   if(!"ACTIVE".equals(c.get("status")))throw new Violation("invalid_transition");
   var asked=Boolean.TRUE.equals(c.get("two"))?db.rows("SELECT requested_by FROM "+S+"control_rule_retirements WHERE config_id=?",id):List.<Map<String,Object>>of();
   // A picked job is the second person only: asking, and any rule that one person takes out of use, needs the right itself.
   if(asked.isEmpty())a.require(Perm.CONFIG_REVIEW);else people.checkRetirement(a);
   if(Boolean.TRUE.equals(c.get("two"))){
    if(asked.isEmpty()){
     db.jdbc.update("INSERT INTO "+S+"control_rule_retirements(cell_id,facility_id,config_id,requested_by,command_id) VALUES (?,?,?,?,?)",a.cell(),a.facility(),id,a.id(),key);
     db.audit(a,key,"CONFIG",id,"RETIREMENT_ASKED","ACTIVE","ACTIVE",m());
     return new Reply(202,m("configId",id,"status","RETIREMENT_WAITING"));
    }
    if(a.id().equals(Db.uuid(asked.getFirst().get("requestedBy"))))throw new Violation("controlled_needs_two_people");
   }
   db.jdbc.update("UPDATE "+S+"governed_config_versions SET status='RETIRED',retired_by=?,retired_at=?,row_version=row_version+1 WHERE config_id=?",a.id(),db.ts(db.now()),id);
   db.audit(a,key,"CONFIG",id,"RETIRED","ACTIVE","RETIRED",m());
   return new Reply(200,m("configId",id,"status","RETIRED"));
  });
 }

 public List<Map<String,Object>> list(Actor a,String kind){
  // Who proposes or reviews the rules reads them without pharmacy.read, which opens the prescriptions.
  people.readsAll(a,SecondPersonService.SETTINGS,Perm.CONFIG_PROPOSE,Perm.CONFIG_REVIEW,Perm.READ);
  kind(kind);
  return db.scoped(a,()->db.whole("SELECT config_id,kind,config_key,version,body,source_citation,status,proposed_by,proposed_by=? AS proposed_by_me,NOT "+S+"second_person_required(cell_id,facility_id,'SETTINGS') AND NOT (kind='PRODUCT_CONTROL' AND "+S+"ever_controlled(cell_id,facility_id,ARRAY[config_key::text])) AS own_proposal_allowed,(SELECT r.requested_by=? FROM "+S+"control_rule_retirements r WHERE r.config_id="+S+"governed_config_versions.config_id) AS retirement_asked_by_me,proposed_at,reviewed_by,reviewed_at,review_note FROM "+S+"governed_config_versions WHERE kind=? ORDER BY config_key,version DESC",a.id(),a.id(),kind));
 }
}
