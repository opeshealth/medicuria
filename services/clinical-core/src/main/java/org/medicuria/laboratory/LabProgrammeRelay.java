package org.medicuria.laboratory;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Relays verified and amended laboratory results to the health programmes service (MAL-F-P04, POST /api/v1/programmes/mal/lab-evidence), from the
 * clinical outbox like LabNotificationRelay. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * <p>The relay reads the result through M11's own read API (order detail, results, and the result-to-order lookup) with a lab:read service token, so care
 * scope and row security apply, and sends test, method, specimen and organism together (audit finding A01).
 * <p>Nothing is invented. Which tests are programme evidence, the code system and version of each test, and what each analyte means as an organism come
 * only from the programmes service's ACTIVE approved code lists (MAL TEST, TEST_SYSTEM and ORGANISM_MAP; two people approve each list), read with a
 * programmes:surveillance:read token. A result of a test that is not on the approved TEST list is not programme evidence: the event is done and nothing is
 * sent. A result of an approved test that cannot be mapped (no approved code system, no approved organism, no method or specimen) is held: the event stays
 * pending with the reason as its error class (NOT_MAPPABLE_*), is logged, and is sent once the hospital approves the mapping.
 * <p>lab.result.amended names the amended result only; the order is found through GET /api/v1/clinical/lab/results/{id}, and the amendment is sent as a
 * correction of the first result of the chain, its version being one more than the number of amendments. The outbox event id is the idempotency key, so a
 * retry after a lost answer is the same command. A refusal is dead-lettered after 10 attempts; an outage is retried for as long as it lasts.
 */
public final class LabProgrammeRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M11_PROGRAMMES_",READ_PREFIX="MEDICURIA_M11_PROGRAMMES_READ_",CODES_PREFIX="MEDICURIA_M11_PROGRAMMES_CODES_";
 static final Set<String> WRITE_PERMISSIONS=Set.of("programmes:outbox:command"),READ_PERMISSIONS=Set.of("lab:read"),CODES_PERMISSIONS=Set.of("programmes:surveillance:read"),AGGREGATES=Set.of("lab_result");
 static final String PATH="/api/v1/programmes/mal/lab-evidence",CODE_LISTS="/api/v1/programmes/code-lists?programme=MAL",LAB="/api/v1/clinical/lab/";
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000011a3");
 private static final System.Logger LOG=System.getLogger(LabProgrammeRelay.class.getName());
 private final ServiceReader writer,reader,codes;private final boolean synthetic;
 LabProgrammeRelay(ServiceReader writer,ServiceReader reader,ServiceReader codes,boolean synthetic){
  this.writer=Objects.requireNonNull(writer);this.reader=Objects.requireNonNull(reader);this.codes=Objects.requireNonNull(codes);this.synthetic=synthetic;
 }

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and nothing is sent. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX))){
    String flag=ServiceReader.Https.required(env,PREFIX+"SYNTHETIC");
    if(!Set.of("true","false").contains(flag))throw new IllegalArgumentException("synthetic flag");
    return runner(new ServiceReader.Https(env,PREFIX,WRITE_PERMISSIONS,cell,tenant,clock),new ServiceReader.Https(env,READ_PREFIX,READ_PERMISSIONS,cell,tenant,clock),
     new ServiceReader.Https(env,CODES_PREFIX,CODES_PERMISSIONS,cell,tenant,clock),Boolean.parseBoolean(flag),dispatcher,clock);
   }
   warnings.add(PREFIX+"* is not configured: verified laboratory results stay pending and no malaria evidence reaches the programmes service.");
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid: verified laboratory results stay pending and no malaria evidence reaches the programmes service.");}
  return null;
 }
 static ClinicalOutboxRunner runner(ServiceReader writer,ServiceReader reader,ServiceReader codes,boolean synthetic,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),AGGREGATES,new LabProgrammeRelay(writer,reader,codes,synthetic),clock);
 }

 /** The event is approved programme evidence that cannot be mapped yet: it stays pending, with the reason as its error class. */
 static ClinicalOutboxDispatcher.Unavailable held(Event e,String reason,String detail){
  LOG.log(System.Logger.Level.WARNING,"laboratory event "+e.eventId()+" is held as not mappable ("+reason+"): "+detail+"; it is sent once the mapping is approved");
  return new ClinicalOutboxDispatcher.Unavailable("NOT_MAPPABLE_"+reason);
 }
 private static String text(Object v){return v==null?null:String.valueOf(v);}
 @SuppressWarnings("unchecked")
 private static List<Map<String,Object>> list(Object v){return v instanceof List<?> l?(List<Map<String,Object>>)l:List.of();}
 private static Map<String,Object> read(ServiceReader from,TrustedAccessContext actor,String path,String outage)throws ClinicalOutboxDispatcher.Unavailable{
  try{return from.get(actor,path).map(ContentJson::object).orElseThrow(()->new IllegalStateException("record not found"));}
  catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable(outage);}
 }
 /** The ACTIVE approved list of a purpose, or null when the hospital has not approved one. */
 private static List<String> active(Map<String,Object> lists,String purpose){
  for(var l:list(lists.get("items")))if(purpose.equals(l.get("purpose"))&&"ACTIVE".equals(l.get("status"))&&l.get("codes") instanceof List<?> c)return c.stream().map(String::valueOf).toList();
  return null;
 }
 /** The parts after the local code of the one tuple for that code, or null. */
 private static String[] mapped(List<String> tuples,String local){
  if(tuples==null||local==null)return null;
  return tuples.stream().filter(t->t.startsWith(local+"|")).map(t->t.substring(local.length()+1).split("\\|",-1)).findFirst().orElse(null);
 }
 private static String id(Map<String,Object> p,String key){return UUID.fromString(String.valueOf(p.get(key))).toString();}

 /** The evidence request for one event, or empty when the event is not programme evidence. Throws Unavailable to hold or retry it. */
 Optional<Map<String,Object>> request(Event e)throws ClinicalOutboxDispatcher.Unavailable{
  if(!Set.of("lab.result.verified","lab.result.amended").contains(e.eventType()))return Optional.empty();
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  var actor=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  boolean amended="lab.result.amended".equals(e.eventType());
  // The result whose values are sent: the verified one, or the amending one.
  String values=amended?id(p,"amendedBy"):id(p,"resultId");
  String order=amended?id(read(reader,actor,LAB+"results/"+values,"M11_READ_UNAVAILABLE"),"orderId"):id(p,"orderId");
  var detail=read(reader,actor,LAB+"orders/"+order,"M11_READ_UNAVAILABLE");
  var results=list(read(reader,actor,LAB+"orders/"+order+"/results","M11_READ_UNAVAILABLE").get("results"));
  Map<String,Map<String,Object>> byId=new HashMap<>();
  for(var x:results)byId.put(text(x.get("resultId")),x);
  var r=byId.get(values);
  if(r==null)throw new IllegalStateException("result not in its order");
  // An amendment travels on lab.result.amended, never as a first result.
  if(!amended&&r.get("amendsResultId")!=null)return Optional.empty();
  if(!"VERIFIED".equals(r.get("status")))return Optional.empty();
  String root=values;int version=1;
  while(byId.get(root)!=null&&byId.get(root).get("amendsResultId")!=null){
   root=text(byId.get(root).get("amendsResultId"));version++;
   if(version>1000)throw new IllegalStateException("amendment chain");
  }
  if(amended&&(version<2||!id(p,"resultId").equals(text(r.get("amendsResultId")))))throw new IllegalStateException("amendment chain does not match the event");

  String test=text(r.get("testCode"));
  var lists=read(codes,actor,CODE_LISTS,"PROGRAMMES_CODES_UNAVAILABLE");
  var tests=active(lists,"TEST");
  if(tests==null)throw held(e,"NO_TEST_LIST","no approved malaria test list");
  if(!tests.contains(test))return Optional.empty();
  String[] system=mapped(active(lists,"TEST_SYSTEM"),test);
  if(system==null||system.length!=2)throw held(e,"TEST_SYSTEM","no approved code system and version for test "+test);
  String analyte=text(r.get("analyteCode"));
  String[] organism=mapped(active(lists,"ORGANISM_MAP"),analyte);
  if(organism==null||organism.length!=1)throw held(e,"ORGANISM","no approved organism for analyte "+analyte+" of test "+test);
  String specimen=list(detail.get("specimens")).stream().filter(s->String.valueOf(r.get("specimenId")).equals(text(s.get("specimenId")))).map(s->text(s.get("specimenTypeCode"))).filter(Objects::nonNull).findFirst().orElse(null);
  String method=text(r.get("methodCode"));
  if(method==null)throw held(e,"METHOD","result "+values+" has no method");
  if(specimen==null)throw held(e,"SPECIMEN","result "+values+" has no specimen type");

  Map<String,Object> body=new TreeMap<>();
  body.put("resultRef",root);body.put("resultVersion",version);body.put("orderRef",order);body.put("patientRef",text(detail.get("patientId")));body.put("caseId",null);
  body.put("testCode",test);body.put("testSystem",system[0]);body.put("testVersion",system[1]);body.put("method",method);body.put("specimen",specimen);
  body.put("organism",organism[0]);body.put("interpretation",text(r.get("interpretation")));body.put("status",amended?"corrected":"final");
  body.put("observedAt",text(r.get("observedAt")));body.put("synthetic",synthetic);
  return Optional.of(body);
 }

 /**
  * Sends one verified result to the health programmes. A result without an approved code is held, not given up; a correction waits until its first
  * result has arrived.
  */
 @Override public void publish(Event e)throws Exception{
  var body=request(e);
  if(body.isEmpty())return;
  ServiceReader.Reply reply;
  try{reply=writer.command(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),PATH,body.get(),e.eventId());}
  catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("PROGRAMMES_UNAVAILABLE");}
  if(reply.status()==200||reply.status()==201)return;
  Object error=reply.body() instanceof Map<?,?> m?m.get("error"):null;
  // A newer version is already there: this one has nothing to add.
  if("newer_version_exists".equals(error))return;
  // A correction whose first result the programmes service does not hold yet (still held or retrying here): try again later.
  if("invalid_transition".equals(error)&&"corrected".equals(body.get().get("status")))throw new ClinicalOutboxDispatcher.Unavailable("PROGRAMMES_FIRST_RESULT_PENDING");
  // The approved lists changed between the read and the send: hold it like any other unmapped result.
  if("code_not_approved".equals(error)||"code_list_not_approved".equals(error))throw held(e,"REFUSED","the programmes service refused the mapping ("+error+")");
  LOG.log(System.Logger.Level.ERROR,"programmes service refused laboratory evidence (event "+e.eventId()+", "+error+"); it is dead-lettered after 10 attempts");
  throw new IllegalStateException("programmes refused the evidence");
 }
}
