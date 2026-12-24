package org.medicuria.specialty.install;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import static org.medicuria.specialty.install.StrictJson.*;
import static org.medicuria.specialty.install.PackageInstaller.reject;

/** Isolated validation boundary. Returns a receipt for exact checked bytes, NOT a saved
 * clinical record or authorization token. Revalidate under the eventual owner transaction.
 * Only trusted server adapters may construct Context or implement Authority. */
public final class TypedSubmissionValidator {
 public static final int MAX_BYTES=32768, MAX_CHARS=16384, MAX_OWNER_CHECKS=128;
 public record Context(PackageInstaller.Scope scope,UUID actor,UUID patient,UUID episode,UUID assignment,
   String packageCode,int definitionRevision,String definitionDigest,String stage,int currentContentRevision,Instant expiresAt){}
 public record Reference(String module,String kind,UUID recordId,int revision){}
 public record ReferenceProof(PackageInstaller.Scope scope,Reference reference,UUID patient,UUID episode,String status,Instant checkedAt,Instant validUntil){}
 public record Code(String system,String version,String code){}
 public record Request(UUID commandId,UUID episode,UUID patient,String packageCode,int definitionRevision,String definitionDigest,String stage,int expectedContentRevision,Instant occurredAt,UUID supersedesId,String correctionReason,Map<String,Object> answers){}
 public interface Authority {
  /** Verifies Issue71, current active definition, assignment/care access, exact episode and current content revision, temporal/correction policy. */
  boolean context(Context ctx,Request request,TypedDefinition.Compiled schema,Instant now);
  /** Verifies field permission before resolving references and exact approved policy/clinical constraints. */
  boolean field(Context ctx,TypedDefinition.Field field,Object answer,Instant now);
  /** M30 terminology/clinical content owner verifies concept, version, field and value-specific policy. */
  boolean code(Context ctx,TypedDefinition.Field field,Code code,Instant now);
  /** Authoritative scoped record resolution. The port MUST authenticate the source and recheck consent, record kind, revision, purpose, current status and episode relation. */
  ReferenceProof reference(Context ctx,TypedDefinition.Field field,Reference ref,Instant now);
 }
 public static final Authority UNCOMMISSIONED=new Authority(){
  public boolean context(Context c,Request r,TypedDefinition.Compiled s,Instant n){return false;}
  public boolean field(Context c,TypedDefinition.Field f,Object a,Instant n){return false;}
  public boolean code(Context c,TypedDefinition.Field f,Code v,Instant n){return false;}
  public ReferenceProof reference(Context c,TypedDefinition.Field f,Reference r,Instant n){return null;}
 };
 public record Validation(String requestDigest,String schemaDigest,UUID commandId,UUID episode,int expectedContentRevision,int checkedAnswers,int authorityLookups,String status){}
 private final Authority authority;private final Clock clock;
 public TypedSubmissionValidator(Authority authority,Clock clock){this.authority=Objects.requireNonNull(authority);this.clock=Objects.requireNonNull(clock);}
 /**
  * Checks a filled form against its definition: known fields only, required ones present, a reason when a value is not known, and the right to fill each
  * field. It saves nothing.
  */
 public Validation validate(TypedDefinition.Compiled schema,Context ctx,byte[] input){
  Objects.requireNonNull(schema);if(input==null||input.length==0||input.length>MAX_BYTES)throw reject("typed_submission_size");byte[] bytes=input.clone();
  Request r=decode(bytes);
  Instant now=clock.instant();checkContext(schema,ctx,r,now);
  TypedDefinition.Stage stage=schema.stages().get(r.stage());if(stage==null||r.answers().isEmpty()||!stage.fields().keySet().containsAll(r.answers().keySet()))throw reject("typed_answer_inventory");
  int[] lookups={0};List<ReferenceProof> proofs=new ArrayList<>();
  for(TypedDefinition.Field f:stage.fields().values()){
   if(!r.answers().containsKey(f.id())){if(f.required())throw reject("typed_required_missing");continue;}
   Map<String,Object> a=object(r.answers().get(f.id()));String state=text(a.get("state"),20);
   if(!f.states().contains(state))throw reject("typed_value_state_denied");
   if("KNOWN".equals(state))keys(a,"state","value");
   else{keys(a,"state","reason");text(a.get("reason"),1000);}
   // No owner/terminology lookup can run until the field policy permits it.
   if(!authority.field(ctx,f,a,clock.instant()))throw reject("typed_field_denied");
   if("KNOWN".equals(state))value(ctx,f,f.node(),a.get("value"),lookups,proofs);
  }
  Instant end=clock.instant();if(end.isBefore(now)||end.isAfter(now.plus(PackageInstaller.MAX_EVIDENCE_AGE)))throw reject("typed_validation_expired");
  for(ReferenceProof p:proofs)if(!fresh(p,end))throw reject("typed_reference_stale");
  checkContext(schema,ctx,r,end);
  return new Validation(PackageInstaller.sha(bytes),schema.digest(),r.commandId(),r.episode(),r.expectedContentRevision(),r.answers().size(),lookups[0],"VALIDATED_NOT_PERSISTED");
 }
 /** Parse exact request bytes before locking the authoritative episode; no authorization implied. */
 static Request decode(byte[] input){
  if(input==null||input.length==0||input.length>MAX_BYTES)throw reject("typed_submission_size");byte[] bytes=input.clone();
  if(PackageInstaller.utf8(bytes).length()>MAX_CHARS)throw reject("typed_submission_size");
  Map<String,Object> m=keys(parse(bytes,MAX_BYTES),"commandId","episodeRef","patientRef","packageCode","definitionRevision","definitionDigest","stage","expectedContentRevision","occurredAt","supersedesId","correctionReason","answers");
  UUID supersedes=m.get("supersedesId")==null?null:uuid(m.get("supersedesId"));String reason=m.get("correctionReason")==null?null:text(m.get("correctionReason"),1000);
  if((supersedes==null)!=(reason==null))throw reject("typed_correction_reason");
  Request r=new Request(uuid(m.get("commandId")),uuid(m.get("episodeRef")),uuid(m.get("patientRef")),text(m.get("packageCode"),40),integer(m.get("definitionRevision"),1,1_000_000),text(m.get("definitionDigest"),64),text(m.get("stage"),20),integer(m.get("expectedContentRevision"),0,Integer.MAX_VALUE),instant(m.get("occurredAt")),supersedes,reason,object(m.get("answers")));
  if(supersedes!=null&&r.expectedContentRevision()==0)throw reject("typed_correction_revision");
  return r;
 }
 /** The form must be for the patient, episode and package version the person is working on, and that context must still be valid. */
 private void checkContext(TypedDefinition.Compiled s,Context c,Request r,Instant now){
  if(c==null||c.scope()==null||c.actor()==null||c.patient()==null||c.episode()==null||c.assignment()==null||c.expiresAt()==null||!c.expiresAt().isAfter(now)||!c.patient().equals(r.patient())||!c.episode().equals(r.episode())||!s.code().equals(r.packageCode())||!s.code().equals(c.packageCode())||s.revision()!=r.definitionRevision()||s.revision()!=c.definitionRevision()||!s.digest().equals(r.definitionDigest())||!s.digest().equals(c.definitionDigest())||!Objects.equals(c.stage(),r.stage())||!s.stages().containsKey(r.stage())||c.currentContentRevision()!=r.expectedContentRevision()||r.occurredAt().isAfter(now)||!authority.context(c,r,s,now))throw reject("typed_context_denied");
 }
 /** Checks one value against its type. Codes and references to other modules are confirmed with their owner; an observation in the future is refused. */
 private void value(Context c,TypedDefinition.Field f,Map<String,Object> n,Object v,int[] checks,List<ReferenceProof> proofs){
  if(v==null)throw reject("typed_known_value_missing");
  switch(TypedDefinition.kind(n)){
   case "TEXT"->text(v,integer(n.get("maxLength"),1,4000));
   case "DECIMAL"->{if(!(v instanceof BigDecimal d)||d.precision()>integer(n.get("precision"),1,18)||d.scale()>integer(n.get("scale"),0,9))throw reject("typed_decimal_invalid");}
   case "DATE"->date(v);
   case "INSTANT"->{if(instant(v).isAfter(clock.instant()))throw reject("typed_future_observation");}
   case "BOOLEAN"->flag(v);
   case "ENUM"->{if(!array(n.get("values")).contains(v))throw reject("typed_enum_invalid");}
   case "CODE"->{Map<String,Object> x=keys(v,"system","version","code");if(!Objects.equals(n.get("system"),x.get("system"))||!Objects.equals(n.get("version"),x.get("version")))throw reject("typed_code_version");Code code=new Code(TypedDefinition.identifier(x.get("system"),240),TypedDefinition.identifier(x.get("version"),100),TypedDefinition.identifier(x.get("code"),120));lookup(checks);if(!authority.code(c,f,code,clock.instant()))throw reject("typed_code_denied");}
   case "REF"->{Map<String,Object> x=keys(v,"ownerModule","recordKind","recordRef","revision");String mod=text(x.get("ownerModule"),3),kind=TypedDefinition.identifier(x.get("recordKind"),64);if(!array(n.get("modules")).contains(mod)||!array(n.get("recordKinds")).contains(kind))throw reject("typed_reference_type");Reference ref=new Reference(mod,kind,uuid(x.get("recordRef")),integer(x.get("revision"),1,Integer.MAX_VALUE));lookup(checks);ReferenceProof p=authority.reference(c,f,ref,clock.instant());if(p==null||!c.scope().equals(p.scope())||!ref.equals(p.reference())||!"CONFIRMED".equals(p.status())||!fresh(p,clock.instant()))throw reject("typed_reference_denied");
    String mode=(String)n.get("subjectMode");if(("FACILITY".equals(mode)&&(p.patient()!=null||p.episode()!=null))||("PATIENT".equals(mode)&&(!c.patient().equals(p.patient())||(p.episode()!=null&&!c.episode().equals(p.episode()))))||("PATIENT_EPISODE".equals(mode)&&(!c.patient().equals(p.patient())||!c.episode().equals(p.episode()))))throw reject("typed_reference_scope");proofs.add(p);}
   case "OBJECT"->{Map<String,Object> x=object(v),ps=object(n.get("properties"));if(!ps.keySet().containsAll(x.keySet())||!x.keySet().containsAll(array(n.get("required"))))throw reject("typed_object_fields");for(var e:x.entrySet())value(c,f,object(ps.get(e.getKey())),e.getValue(),checks,proofs);}
   case "LIST"->{List<Object> xs=array(v);if(xs.size()<integer(n.get("minItems"),1,64)||xs.size()>integer(n.get("maxItems"),1,64))throw reject("typed_list_bounds");Set<Object> seen=new HashSet<>();Map<String,Object> child=object(n.get("item"));for(Object x:xs){Object identity=TypedDefinition.kind(child).equals("REF")?referenceIdentity(x):numericIdentity(x);if(!seen.add(identity))throw reject("typed_duplicate_item");value(c,f,child,x,checks,proofs);}}
   default->throw reject("typed_node_unsupported");
  }
 }
 /** Structural duplicate detection is numeric-scale insensitive. A repeated reference to
  * the same source identity at two revisions is also refused within a single list. */
 static Object numericIdentity(Object x){
  if(x instanceof BigDecimal d)return d.stripTrailingZeros();
  if(x instanceof Map<?,?> m){Map<Object,Object> a=new LinkedHashMap<>();m.forEach((k,v)->a.put(k,numericIdentity(v)));return a;}
  if(x instanceof List<?> l)return l.stream().map(TypedSubmissionValidator::numericIdentity).toList();return x;
 }
 static List<String> referenceIdentity(Object x){Map<String,Object> m=keys(x,"ownerModule","recordKind","recordRef","revision");return List.of(text(m.get("ownerModule"),3),text(m.get("recordKind"),64),uuid(m.get("recordRef")).toString());}
 private static void lookup(int[] n){if(++n[0]>MAX_OWNER_CHECKS)throw reject("typed_authority_budget");}
 private static boolean fresh(ReferenceProof p,Instant now){return p.checkedAt()!=null&&p.validUntil()!=null&&!p.checkedAt().isAfter(now)&&!p.checkedAt().isBefore(now.minus(PackageInstaller.MAX_EVIDENCE_AGE))&&p.validUntil().isAfter(now);}
 static Instant instant(Object x){String s=text(x,40);if(!s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})"))throw reject("typed_instant_invalid");try{OffsetDateTime d=OffsetDateTime.parse(s);if(d.getYear()<1)throw reject("typed_instant_invalid");return d.toInstant();}catch(DateTimeException e){throw reject("typed_instant_invalid");}}
 static LocalDate date(Object x){String s=text(x,10);if(!s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))throw reject("typed_date_invalid");try{LocalDate d=LocalDate.parse(s);if(d.getYear()<1)throw reject("typed_date_invalid");return d;}catch(DateTimeException e){throw reject("typed_date_invalid");}}
}
