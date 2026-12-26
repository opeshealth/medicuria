package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Registers of the drawn health-programme pages that had no service (part A): check-in coverage exceptions (UHC), fever screening, community events,
 * community visits, investigations, contacts and district feedback (surveillance), benefit estimates and covered services used (UHC), plus the computed
 * use and access report. Each register is one table (V097) with the drawn steps as its only transitions; the database refuses any other transition.
 * A step drawn as "second person" needs the approve permission and another person than the author, unless the hospital set register_single_person_verify,
 * which is stamped on the row when it is made. Every change writes its audit and outbox event in the same transaction (Db.audit) and a step row.
 */
@Service
public class Registers {
 static final String S="medicuria_programmes.";
 /** REF: the id of a record that another module keeps (a laboratory order, a prescription, a stay). */
 enum Kind{PATIENT,TEXT,INT,TENTHS,DATE,ENUM,REF}
 record Field(String name,String column,Kind kind,boolean required,int min,int max,List<String> options){
  static Field patient(){return new Field("patientRef","patient_ref",Kind.PATIENT,true,0,0,List.of());}
  static Field text(String n,String c,boolean req,int max){return new Field(n,c,Kind.TEXT,req,req?1:0,max,List.of());}
  static Field integer(String n,String c,int min,int max){return new Field(n,c,Kind.INT,true,min,max,List.of());}
  static Field date(String n,String c){return new Field(n,c,Kind.DATE,true,0,0,List.of());}
  static Field options(String n,String c,String... o){return new Field(n,c,Kind.ENUM,true,0,0,List.of(o));}
 }
 record Step(String id,Set<String> from,String to,boolean reason,boolean second){}
 /** FINANCE, MAPPING and IDENTITY: the form registers of V104 (RegistersForms) on finance and exchange pages. */
 enum Area{SURVEILLANCE,COVERAGE,FINANCE,MAPPING,IDENTITY}
 record Def(String name,String table,String aggregate,Area area,String start,List<Field> fields,Map<String,Step> steps){
  String read(){return switch(area){case SURVEILLANCE->Perm.SURVEILLANCE_READ;case COVERAGE->Perm.COVERAGE_READ;case FINANCE->Perm.FINANCE_READ;case MAPPING->Perm.MAPPING_READ;case IDENTITY->Perm.IDENTITY_READ;};}
  String command(){return switch(area){case SURVEILLANCE->Perm.SURVEILLANCE_COMMAND;case COVERAGE->Perm.COVERAGE_COMMAND;case FINANCE->Perm.FINANCE_COMMAND;case MAPPING->Perm.MAPPING_COMMAND;case IDENTITY->Perm.IDENTITY_COMMAND;};}
  String approve(){return switch(area){case SURVEILLANCE->Perm.SURVEILLANCE_APPROVE;case COVERAGE->Perm.COVERAGE_APPROVE;case FINANCE->Perm.FINANCE_APPROVE;case MAPPING->Perm.MAPPING_APPROVE;case IDENTITY->Perm.IDENTITY_APPROVE;};}
 }
 static Map<String,Step> steps(Step... s){Map<String,Step> out=new LinkedHashMap<>();for(Step x:s)out.put(x.id(),x);return Map.copyOf(out);}
 static Step step(String id,String to,boolean reason,boolean second,String... from){return new Step(id,Set.of(from),to,reason,second);}

 /** The drawn registers. The step ids, states and second-person marks are those of the drawing (lib/programmes/drawn/spec.generated.ts). */
 static final Map<String,Def> DEFS;
 static{
  List<Def> l=List.of(
   new Def("checkin","uhc_checkin_exceptions","UHC_CHECKIN_EXCEPTION",Area.COVERAGE,"OPEN",
    List.of(Field.patient(),Field.text("problem","problem",true,500),Field.options("decision","decision","PAY_THEN_CLAIM","WAIVER_ASKED","EMERGENCY_FIRST")),
    steps(step("a0","DONE",true,false,"OPEN"))),
   new Def("fever","sur_fever_screens","SUR_FEVER_SCREEN",Area.SURVEILLANCE,"NEW",
    List.of(Field.patient(),new Field("temperature","temperature_tenths",Kind.TENTHS,true,300,450,List.of()),Field.integer("feverDays","fever_days",0,60),
     Field.text("dangerSigns","danger_signs",false,500),Field.options("risk","risk","LOW","HIGH")),
    steps(step("a0","DONE",false,false,"NEW"))),
   new Def("community","sur_community_events","SUR_COMMUNITY_EVENT",Area.SURVEILLANCE,"NEW",
    List.of(Field.text("area","area",true,120),Field.text("event","event_text",true,1000),Field.integer("peopleAffected","people_affected",0,1000000)),
    steps(step("a0","PENDING",false,false,"NEW"),step("a1","OK",false,true,"PENDING"),step("a2","NEW",true,false,"PENDING"))),
   new Def("events","sur_community_visits","SUR_COMMUNITY_VISIT",Area.SURVEILLANCE,"NEW",
    List.of(Field.text("area","area",true,120),Field.date("visitDate","visit_date"),Field.text("findings","findings",true,1000)),
    steps(step("a0","DONE",false,false,"NEW"))),
   new Def("investig","sur_investigations","SUR_INVESTIGATION",Area.SURVEILLANCE,"NEW",
    List.of(Field.text("subjectRef","subject_ref",true,120),Field.text("investigator","investigator",true,160),Field.date("dueDate","due_date"),Field.text("findings","findings",false,1000)),
    steps(step("a0","PROGRESS",false,false,"NEW"),step("a1","DONE",true,false,"PROGRESS"))),
   new Def("contacts","sur_contacts","SUR_CONTACT",Area.SURVEILLANCE,"OPEN",
    List.of(Field.text("caseRef","case_ref",true,120),Field.text("contactName","contact_name",true,160),Field.text("relationship","relationship",true,80),
     Field.date("lastExposure","last_exposure"),Field.date("followUntil","follow_until")),
    steps(step("a0","OPEN",true,false,"OPEN"),step("a1","ALERT",true,false,"OPEN"),step("a2","CLOSED",true,false,"OPEN","ALERT"))),
   new Def("feedback","sur_district_feedback","SUR_DISTRICT_FEEDBACK",Area.SURVEILLANCE,"OPEN",
    List.of(Field.text("from","from_name",true,160),Field.text("comment","comment_text",true,1000),Field.text("correctiveAction","corrective_action",false,1000),Field.date("dueDate","due_date")),
    steps(step("a0","PROGRESS",true,false,"OPEN"),step("a1","CLOSED",true,false,"PROGRESS"))),
   new Def("estimate","uhc_benefit_estimates","UHC_BENEFIT_ESTIMATE",Area.COVERAGE,"NEW",List.of(Field.patient()),
    steps(step("a0","DONE",false,false,"NEW"),step("a1","REJECTED",true,false,"NEW"))),
   new Def("consume","uhc_service_consumption","UHC_SERVICE_CONSUMPTION",Area.COVERAGE,"NEW",
    List.of(Field.patient(),Field.text("reservationRef","reservation_ref",false,120)),
    steps(step("a0","DONE",false,false,"NEW"),step("a1","REJECTED",true,true,"DONE"))));
  Map<String,Def> m=new LinkedHashMap<>();for(Def d:l)m.put(d.name(),d);for(Def d:RegistersForms.defs())m.put(d.name(),d);DEFS=Map.copyOf(m);
 }
 static Def def(String name){Def d=DEFS.get(name);if(d==null)throw new Violation("not_found");return d;}

 public record RegisterEntry(Map<String,Object> values){}
 /** sentBy, sentOn (yyyy-mm-dd) and sentWay belong to the step "sent"; ownerRef to the step "order". */
 public record RegisterStep(Long expectedVersion,String reason,String sentBy,String sentOn,String sentWay,String ownerRef,String condition){
  RegisterStep(Long expectedVersion,String reason){this(expectedVersion,reason,null,null,null,null,null);}
  RegisterStep(Long expectedVersion,String reason,String sentBy,String sentOn,String sentWay,String ownerRef){this(expectedVersion,reason,sentBy,sentOn,sentWay,ownerRef,null);}
 }
 /** The step that keeps the reference of the hospital's own order on a malaria line, without changing its state. */
 static final String ORDER_STEP="order";
 /** "Make a case" on the signal list opens the case itself, in the same transaction as the step. */
 private boolean makesCase(Def d,String stepId){return "signals".equals(d.name())&&"a0".equals(stepId);}
 /** What the reference of each register names in its owner's module. */
 static final Map<String,String> OWNER_KIND=Map.of("mtest","LAB_ORDER","plan","PRESCRIPTION","severe","ADMISSION");

 /** Asks the owner whether the order exists. Without it, or when the owner cannot answer, the reference is kept as the person chose it. */
 @org.springframework.beans.factory.annotation.Autowired(required=false) OwnerRecords owners;
 private final Db db;
 /** Hospital calendar when the caller names none: M02's facility setting, else medicuria.programmes.facility-zone (install default in application.yml). */
 private final FacilityZones zones;
 /** Direct construction (tests): the deployment zone is MEDICURIA_PROGRAMMES_FACILITY_ZONE when set. */
 public Registers(Db db){this(db,System.getenv().getOrDefault("MEDICURIA_PROGRAMMES_FACILITY_ZONE",""));}
 /** Spring: the install default of the facility time zone comes from application.yml, never from a Java constant. */
 @org.springframework.beans.factory.annotation.Autowired
 public Registers(Db db,@org.springframework.beans.factory.annotation.Value("${medicuria.programmes.facility-zone:}") String facilityZone){this.db=db;this.zones=FacilityZones.programmes(facilityZone);}

 // ---------------------------------------------------------------- reads
 public Map<String,Object> list(Actor a,String register,String status,int page,int size){
  Def d=def(register);a.require(d.read()); // Perm.SURVEILLANCE_READ or Perm.COVERAGE_READ, by register
  if(page<0||page>10000||size<1||size>100)throw new Violation("invalid_field",List.of("page"));
  if(status!=null)code(status,"status");
  return db.scoped(a,()->db.pageOf(db.rows("SELECT * FROM "+S+d.table()+" WHERE (?::text IS NULL OR status=?) ORDER BY created_at DESC,id LIMIT ? OFFSET ?",status,status,size,(long)page*size),page,size,
   db.jdbc.queryForObject("SELECT count(*) FROM "+S+d.table()+" WHERE (?::text IS NULL OR status=?)",Long.class,status,status)));
 }
 /** One register entry with every step taken on it. */
 public Map<String,Object> history(Actor a,String register,UUID id){
  Def d=def(register);a.require(d.read()); // Perm.SURVEILLANCE_READ or Perm.COVERAGE_READ, by register
  return db.scoped(a,()->{
   var row=db.one("SELECT * FROM "+S+d.table()+" WHERE id=?",id);
   row.put("steps",db.rows("SELECT step,from_status,to_status,reason,actor_id,recorded_at FROM "+S+"programme_register_steps WHERE register=? AND record_id=? ORDER BY recorded_at,id",d.name(),id));
   return row;
  });
 }

 // ---------------------------------------------------------------- create
 public Reply create(Actor a,UUID cmd,String register,RegisterEntry q){
  Def d=def(register);a.require(d.command()); // Perm.SURVEILLANCE_COMMAND or Perm.COVERAGE_COMMAND, by register
  Map<String,Object> v=q==null||q.values()==null?Map.of():q.values();
  if(d.name().equals("estimate"))return createEstimate(a,cmd,d,v);
  if(d.name().equals("consume"))return createConsumption(a,cmd,d,v);
  List<String> cols=new ArrayList<>();List<Object> args=new ArrayList<>();
  for(Field f:d.fields()){cols.add(f.column());args.add(value(f,v.get(f.name())));}
  if(d.name().equals("contacts")&&((java.sql.Date)args.get(4)).before((java.sql.Date)args.get(3)))throw new Violation("invalid_field",List.of("followUntil"));
  int ref=cols.indexOf("owner_ref");
  if(ref>=0&&args.get(ref)!=null)ownerHas(a,d,(UUID)args.get(ref),(UUID)args.get(cols.indexOf("patient_ref")));
  return db.command(a,cmd,"REGISTER|"+d.name(),q,()->insert(a,cmd,d,cols,args,m()));
 }
 /** Refuses a reference that its owner says it does not have. Asked outside any database transaction. */
 private void ownerHas(Actor a,Def d,UUID ref,UUID patient){
  if(owners!=null&&owners.check(a,OWNER_KIND.get(d.name()),ref.toString(),patient)==OwnerRecords.Answer.ABSENT)throw new Violation("owner_record_not_found",List.of("ownerRef"));
 }
 /** Writes an entry with its first step and its audit row. Whether one person may verify it is stamped from the hospital's setting at this moment. */
 private Reply insert(Actor a,UUID cmd,Def d,List<String> cols,List<Object> args,Map<String,Object> details){
  boolean single=FacilitySettings.current(db).getOrDefault("register_single_person_verify",0L)==1L;
  UUID id=UUID.randomUUID();
  List<Object> all=new ArrayList<>(List.of(id,a.cell(),a.facility(),d.start(),single,a.id(),cmd));all.addAll(args);
  String casts=String.join(",",cols.stream().map(c->c.equals("lines")?"?::jsonb":"?").toList());
  db.jdbc.update("INSERT INTO "+S+d.table()+"(id,cell_id,facility_id,status,single_person_allowed,created_by,command_id,"+String.join(",",cols)+") VALUES(?,?,?,?,?,?,?,"+casts+")",all.toArray());
  db.jdbc.update("INSERT INTO "+S+"programme_register_steps(id,cell_id,facility_id,register,record_id,step,from_status,to_status,reason,actor_id,command_id) VALUES(?,?,?,?,?,'create',NULL,?,NULL,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),d.name(),id,d.start(),a.id(),cmd);
  Map<String,Object> det=new TreeMap<>(details);det.put("register",d.name());
  db.audit(a,cmd,d.aggregate(),id,"CREATED",null,d.start(),1,det);
  return new Reply(201,db.one("SELECT * FROM "+S+d.table()+" WHERE id=?",id));
 }

 /** The price of each service comes from the active approved tariff of this hospital; the scheme pays the covered lines at the hospital's share setting. */
 private Reply createEstimate(Actor a,UUID cmd,Def d,Map<String,Object> v){
  UUID patient=(UUID)value(Field.patient(),v.get("patientRef"));
  List<String> codes=serviceCodes(v.get("services"));
  if(!(v.get("explained") instanceof Boolean explained))throw new Violation("invalid_field",List.of("explained"));
  return db.command(a,cmd,"REGISTER|estimate",new RegisterEntry(v),()->{
   long percent=FacilitySettings.current(db).getOrDefault("estimate_scheme_share_percent",80L);
   String currency=null;long total=0,scheme=0;List<Map<String,Object>> lines=new ArrayList<>();
   for(String c:codes){
    var t=tariff(c);
    if(currency==null)currency=(String)t.get("currency");else if(!currency.equals(t.get("currency")))throw new Violation("tariff_currency_mixed",List.of(c));
    long amount=((Number)t.get("amountMinor")).longValue();
    long share=Boolean.TRUE.equals(t.get("covered"))?amount*percent/100:0;
    total+=amount;scheme+=share;
    lines.add(m("serviceCode",c,"tariffId",String.valueOf(t.get("id")),"amountMinor",amount,"schemeMinor",share,"covered",t.get("covered")));
   }
   return insert(a,cmd,d,List.of("patient_ref","service_codes","lines","currency","total_minor","scheme_minor","patient_minor","scheme_percent","explained"),
    List.of(patient,String.join(",",codes),db.encode(lines),currency,total,scheme,total-scheme,(int)percent,explained),m("services",codes.size()));
  });
 }
 /** Records a service used. The price is taken from the approved tariff, never from the request. */
 private Reply createConsumption(Actor a,UUID cmd,Def d,Map<String,Object> v){
  UUID patient=(UUID)value(Field.patient(),v.get("patientRef"));
  String service=code(v.get("serviceCode") instanceof String s?s.strip():null,"serviceCode");
  Object reservation=value(d.fields().get(1),v.get("reservationRef"));
  return db.command(a,cmd,"REGISTER|consume",new RegisterEntry(v),()->{
   var t=tariff(service);
   return insert(a,cmd,d,List.of("patient_ref","service_code","tariff_id","currency","amount_minor","reservation_ref"),
    Arrays.asList(patient,service,t.get("id")==null?null:UUID.fromString(String.valueOf(t.get("id"))),t.get("currency"),((Number)t.get("amountMinor")).longValue(),reservation),m("service",service));
  });
 }
 /** The one active approved tariff of a service on today's hospital date. None, or several payers pricing it differently, is refused rather than guessed. */
 private Map<String,Object> tariff(String service){
  var t=db.rows("SELECT * FROM "+S+"uhc_tariffs WHERE status='ACTIVE' AND service_code=? AND effective_from<=CURRENT_DATE AND (effective_to IS NULL OR effective_to>CURRENT_DATE) ORDER BY effective_from DESC",service);
  if(t.isEmpty())throw new Violation("tariff_missing",List.of(service));
  if(t.stream().map(r->r.get("amountMinor")+"|"+r.get("currency")+"|"+r.get("covered")).distinct().count()>1)throw new Violation("tariff_ambiguous",List.of(service));
  return t.getFirst();
 }
 static List<String> serviceCodes(Object raw){
  if(!(raw instanceof String s))throw new Violation("invalid_field",List.of("services"));
  List<String> out=new ArrayList<>();
  for(String x:s.split("[,;\\n]+")){String c=x.strip();if(c.isEmpty())continue;code(c,"services");if(!out.contains(c))out.add(c);}
  if(out.isEmpty()||out.size()>50)throw new Violation("invalid_field",List.of("services"));
  return out;
 }

 /** One drawn field from JSON: text is trimmed and checked, numbers are whole, temperature has at most one decimal, dates are yyyy-mm-dd. */
 static Object value(Field f,Object raw){
  if(raw==null||(raw instanceof String s&&s.isBlank())){if(f.required())throw new Violation("invalid_field",List.of(f.name()));return null;}
  try{
   return switch(f.kind()){
    case PATIENT,REF->UUID.fromString(String.valueOf(raw).strip());
    case TEXT->text(String.valueOf(raw),f.name(),f.min(),f.max());
    case ENUM->oneOf(String.valueOf(raw),f.name(),f.options().toArray(String[]::new));
    case DATE->java.sql.Date.valueOf(LocalDate.parse(String.valueOf(raw).strip()));
    case INT->{long n=raw instanceof Number x&&x.doubleValue()==Math.rint(x.doubleValue())?x.longValue():Long.parseLong(String.valueOf(raw).strip());
     if(n<f.min()||n>f.max())throw new Violation("invalid_field",List.of(f.name()));yield (int)n;}
    case TENTHS->{var b=new java.math.BigDecimal(String.valueOf(raw).strip().replace(',','.'));
     if(b.scale()>1)throw new Violation("invalid_field",List.of(f.name()));int n=b.movePointRight(1).intValueExact();
     if(n<f.min()||n>f.max())throw new Violation("invalid_field",List.of(f.name()));yield n;}
   };
  }catch(Violation e){throw e;}catch(RuntimeException e){throw new Violation("invalid_field",List.of(f.name()));}
 }

 // ---------------------------------------------------------------- steps
 public Reply step(Actor a,UUID cmd,String register,UUID id,String stepId,RegisterStep q){
  Def d=def(register);Step s=d.steps().get(stepId);
  if(s==null)throw new Violation("not_found");
  a.require(s.second()?d.approve():d.command()); // Perm.SURVEILLANCE_COMMAND, Perm.COVERAGE_COMMAND; second person: Perm.SURVEILLANCE_APPROVE, Perm.COVERAGE_APPROVE
  String why=s.reason()?reason(q.reason()):q.reason()==null||q.reason().isBlank()?null:reason(q.reason());
  SentByHand sent=SentByHand.of(stepId,q.sentBy(),q.sentOn(),q.sentWay());
  UUID ownerRef=ORDER_STEP.equals(stepId)?(UUID)value(new Field("ownerRef","owner_ref",Kind.REF,true,0,0,List.of()),q.ownerRef()):null;
  if(ownerRef!=null){
   var line=db.scoped(a,()->db.one("SELECT patient_ref FROM "+S+d.table()+" WHERE id=?",id));
   ownerHas(a,d,ownerRef,line.get("patientRef")==null?null:UUID.fromString(String.valueOf(line.get("patientRef"))));
  }
  return db.command(a,cmd,"REGISTER_STEP|"+d.name()+"|"+id+"|"+stepId,q,()->{
   var row=db.one("SELECT * FROM "+S+d.table()+" WHERE id=? FOR UPDATE",id);
   long version=((Number)row.get("version")).longValue();
   if(q.expectedVersion()==null||q.expectedVersion()!=version)throw new Violation("stale_version");
   String from=(String)row.get("status");
   if(!s.from().contains(from))throw new Violation("invalid_transition");
   // A report marked Sent before V108 has no person behind it: they may still be written, once.
   if(sent!=null&&row.get("sentWay")!=null)throw new Violation("invalid_transition");
   if(ownerRef!=null&&row.get("ownerRef")!=null)throw new Violation("owner_record_linked");
   String to=ownerRef==null?s.to():from;
   if(s.second()&&a.id().toString().equals(String.valueOf(row.get("createdBy")))&&!Boolean.TRUE.equals(row.get("singlePersonAllowed")))throw new Violation("second_person_required");
   String set="UPDATE "+S+d.table()+" SET status=?,verified_by=COALESCE(?,verified_by),last_step=?,last_reason=?,last_by=?,last_at=clock_timestamp(),version=version+1";
   List<Object> args=Arrays.asList(to,s.second()?a.id():null,stepId,why,a.id());
   if(ownerRef!=null)db.jdbc.update(set+",owner_ref=? WHERE id=?",DrawnSteps.args(args,List.of(ownerRef),id));
   else if(d.steps().containsKey(SentByHand.STEP))db.jdbc.update(set+SentByHand.COLUMNS+" WHERE id=?",DrawnSteps.args(args,SentByHand.columns(sent,to),id));
   else db.jdbc.update(set+" WHERE id=?",DrawnSteps.args(args,List.of(),id));
   db.jdbc.update("INSERT INTO "+S+"programme_register_steps(id,cell_id,facility_id,register,record_id,step,from_status,to_status,reason,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),d.name(),id,stepId,from,to,why,a.id(),cmd);
   db.audit(a,cmd,d.aggregate(),id,"STEP_"+stepId.toUpperCase(Locale.ROOT),from,to,version+1,SentByHand.details(sent,ownerRef==null?m("register",d.name()):m("register",d.name(),"ownerRef",ownerRef.toString())));
   var out=db.one("SELECT * FROM "+S+d.table()+" WHERE id=?",id);
   if(makesCase(d,stepId)){
    // Seen on that day: noon, the same calendar day everywhere in the hospital's zone, and never a moment to come.
    Instant noon=LocalDate.parse(String.valueOf(row.get("whenValue"))).atTime(12,0).toInstant(java.time.ZoneOffset.UTC),now=db.clock.instant();
    UUID patient=row.get("patientRef")==null?null:UUID.fromString(String.valueOf(row.get("patientRef")));
    out.put("caseId",new Surveillance(db,null,"").caseFrom(a,cmd,"SIGNAL:"+id,q.condition(),patient,noon.isAfter(now)?now:noon,why==null?"Case made from the signal list":why).toString());
   }
   return new Reply(200,out);
  });
 }

 // ---------------------------------------------------------------- UHC use and access report (computed, read only)
 /**
  * One row per month of the hospital calendar: patients with a covered or partly covered eligibility answer (served), not-covered answers (refused)
  * and check-in coverage exceptions, in the facility's time zone. Counted from stored answers only; nothing is estimated.
  */
 public Map<String,Object> accessReport(Actor a,Integer months,String zoneName){
  a.require(Perm.COVERAGE_READ);
  int n=months==null?12:months;
  if(zoneName!=null&&!zoneName.isBlank()&&!ZoneId.getAvailableZoneIds().contains(zoneName.strip()))throw new Violation("invalid_field",List.of("zone"));
  if(n<1||n>36)throw new Violation("invalid_field",List.of("months"));
  // The facility zone is read before the transaction: it may ask M02 over the network.
  ZoneId zone=zoneName!=null&&!zoneName.isBlank()?ZoneId.of(zoneName.strip())
   :zones.read(a.cell(),a.facility()).orElseThrow(()->new Violation("invalid_field",List.of("zone")));
  return db.scoped(a,()->{
   YearMonth now=YearMonth.now(db.clock.withZone(zone));
   List<Map<String,Object>> out=new ArrayList<>();
   for(int i=0;i<n;i++){
    YearMonth p=now.minusMonths(i);
    var from=java.sql.Timestamp.from(p.atDay(1).atStartOfDay(zone).toInstant());
    var to=java.sql.Timestamp.from(p.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant());
    long served=db.jdbc.queryForObject("SELECT count(DISTINCT subject_ref) FROM "+S+"uhc_adapter_calls WHERE kind='ELIGIBILITY' AND outcome IN('COVERED','PARTIAL') AND recorded_at>=? AND recorded_at<?",Long.class,from,to);
    long refused=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"uhc_adapter_calls WHERE kind='ELIGIBILITY' AND outcome='NOT_COVERED' AND recorded_at>=? AND recorded_at<?",Long.class,from,to);
    long exceptions=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"uhc_checkin_exceptions WHERE created_at>=? AND created_at<?",Long.class,from,to);
    out.add(m("id",p.toString(),"period",p.toString(),"served",served,"refused",refused,"checkinExceptions",exceptions,"status",p.equals(now)?"OPEN":"CLOSED"));
   }
   return m("items",out,"timeZone",zone.getId());
  });
 }
}
