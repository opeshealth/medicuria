package org.medicuria.registration;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01 authenticated HTTP adapter for patient registration and identity lifecycle. Opt-in, like the longitudinal adapter: no production OIDC or
 * database wiring is shipped here. Tenant, facility and actor come ONLY from the verified bearer; the caller supplies the patient in the URL and
 * a closed set of body fields. Routes (all under /api/v1/clinical/patients):
 *   POST ""                              register (provisional)         GET ""?limit&after  keyset page
 *   GET  "/{id}"                         read with lineage              POST "/{id}/demographics"  update or correction
 *   GET  "/{id}/duplicate-candidates"    possible duplicates            GET  "/{id}/change-history"  old values, and who verified on what evidence
 *   POST "/{id}/identity-verification"   maker-checker verification     POST "/merge-requests"  propose a merge (never merges)
 *   POST "/merge-requests/{id}/decision" a DIFFERENT person decides     GET "/{id}/unmerge-preview"  impact of a reversal
 *   POST "/unmerge-requests"             propose a reversal             POST "/unmerge-requests/{id}/decision"  a DIFFERENT person decides
 *   GET  "/reversal-items"               records to attribute           POST "/reversal-items/{id}/proposal|decision"
 *   POST "/{id}/identity-proofs"         signed local identity proof    POST "/{id}/provisional-reason", GET "/provisional-worklist?limit=&after="
 *   GET  "/names?ids=a,b,c"               name, birth date, age and sex of up to 50 patients of one list, in one read
 *   GET|POST "/identity-proof-settings"  facility settings for identity proofs
 *   GET|POST "/reception-settings"       facility settings for the reception desk (check-in point pick lists, form language, what each page shows)
 *   GET|POST "/provisional-worklist"     identities to complete; POST puts emergency patients without a name, who have no reason yet, on it
 *   GET|POST "/reception-day-plan"       My workday at reception: today's steps of the hospital's day plan and the caller's own "Mark done"
 */
public final class PatientRegistryHttpHandler implements HttpHandler {
 /** Facility/shift/grant posture the registration policy needs; supplied by the verified workforce source, never by the request. */
 public interface Posture { boolean facilityActive(TrustedAccessContext a); boolean shiftValid(TrustedAccessContext a,Instant now); boolean grantsCurrent(TrustedAccessContext a,Instant now); }
 /** Opens a transaction already bound to the actor's scope (ScopedDbTransaction.bind). */
 public interface ScopedConnections { RegistrationJdbc.Connections forActor(TrustedAccessContext a); }

 private static final String BASE="/api/v1/clinical/patients";
 private static final Pattern UUID_RE=Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
 private static final Pattern ROUTE=Pattern.compile("^"+BASE+"(?:/(merge-requests)(?:/("+UUID_RE.pattern()+")/(decision))?|/("+UUID_RE.pattern()+")(?:/(demographics|identity-verification|duplicate-candidates|change-history|lineage|unmerge-preview|identity-proofs|provisional-reason|death-mark))?|/(unmerge-requests)(?:/("+UUID_RE.pattern()+")/(decision))?|/(merge-queue|reversal-items|provisional-worklist|identity-proof-settings|reception-settings|reception-day-plan|counts|duplicate-pairs|names)|/(reversal-items)/("+UUID_RE.pattern()+")/(proposal|decision))?$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private final BearerAdmission bearer;private final ScopedConnections connections;private final Posture posture;private final Clock clock;
 private final byte[] fingerprintKey;
 private final IdentityProofSigner proofSigner;private final PatientIdentityProofService.IdentifierCheck identifiers;
 /** The patient's identity documents for the read ({@link PatientAttributeService#identityDocuments}); null when the attribute store is not wired. */
 public interface IdentityDocuments { List<Map<String,Object>> read(TrustedAccessContext a,UUID patient,Instant now); }
 private final IdentityDocuments documents;
 /** Phones for the recent list ({@link PatientAttributeService#primaryPhones}); null when the attribute store is not wired. */
 public interface RecentPhones { Map<UUID,String> read(TrustedAccessContext a,Collection<UUID> patients,Instant now); }
 /** The hospital's calendar day at an instant (its own time zone setting); without it the reception day plan answers 503. */
 public interface HospitalDay { LocalDate of(TrustedAccessContext a,Instant now); }
 private volatile HospitalDay hospitalDay;
 /** Wires the hospital's day for the reception day plan (My workday). */
 public PatientRegistryHttpHandler hospitalDay(HospitalDay d){this.hospitalDay=d;return this;}
 private LocalDate today(TrustedAccessContext a,Instant now){HospitalDay d=hospitalDay;if(d==null)throw new PatientIdentityJdbc.Refused("unavailable");return d.of(a,now);}
 /** The sealed phone numbers one record needs ({@link PatientAttributeService}): its own history, and other records with the same number. */
 private volatile java.util.function.Function<TrustedAccessContext,PatientAttributeService> patientPhones;
 /** Wires the phone part of the change history and of the possible duplicates; without it both answer without phones. */
 public PatientRegistryHttpHandler patientPhones(java.util.function.Function<TrustedAccessContext,PatientAttributeService> store){this.patientPhones=store;return this;}
 /**
  * The change history of one record. phoneStatus says why the old numbers are missing: refused without patient:attribute-read, unavailable when the
  * store is not wired or could not be read. The rest of the history is then still answered, with phone null.
  */
 private Map<String,Object> changeHistory(PatientIdentityJdbc svc,TrustedAccessContext a,UUID patient,Instant now){
  PatientIdentityJdbc.need(a,"patient:read");
  boolean mayRead=a.capabilities().contains(PatientAttributeService.READ);
  List<PatientAttributeService.PhoneRecord> list=null;String status=mayRead?"unavailable":"refused";
  if(mayRead&&patientPhones!=null)try{list=patientPhones.apply(a).phoneHistory(a,patient,now);status="available";}catch(RuntimeException refusedOrUnavailable){/* said by phoneStatus */}
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("items",svc.changeHistory(a,patient,list,mayRead));out.put("phoneStatus",status);
  return out;
 }
 /**
  * Possible duplicates: the registry's own matches, then the records with the same phone number for a caller who may read contacts. When the numbers
  * cannot be read the other matches are still answered and phoneStatus says so, as in the change history.
  */
 private Map<String,Object> duplicates(PatientIdentityJdbc svc,TrustedAccessContext a,UUID patient,int limit,Instant now){
  List<Map<String,Object>> items=svc.possibleDuplicates(a,patient,limit);
  boolean mayRead=a.capabilities().contains(PatientAttributeService.READ);String status=mayRead?"unavailable":"refused";
  if(mayRead&&patientPhones!=null)try{
   Set<Object> seen=new HashSet<>();for(var m:items)seen.add(m.get("patientId"));
   // The same phone comes first: with a common birth date it must not fall off the end of the list.
   List<Map<String,Object>> all=new ArrayList<>();for(var m:patientPhones.apply(a).samePhone(a,patient,limit,now))if(!seen.contains(m.get("patientId")))all.add(m);
   all.addAll(items);items=all.size()>limit?new ArrayList<>(all.subList(0,limit)):all;status="available";
  }catch(RuntimeException refusedOrUnavailable){/* said by phoneStatus */}
  Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);out.put("phoneStatus",status);
  return out;
 }
 private volatile RecentPhones phones;
 /** Wires the phone column of the reception Patients list; without it every item carries phone null. */
 public PatientRegistryHttpHandler recentPhones(RecentPhones p){this.phones=p;return this;}
 /**
  * Adds "phone" to every item of a recent-list page. The value is shown only to callers holding
  * patient:attribute-read; for anyone else, or when the store is not wired or refuses, phone is null
  * and the list itself still answers (the phone is a convenience, never a reason to fail the page).
  */
 @SuppressWarnings("unchecked")
 private Map<String,Object> attachPhones(Map<String,Object> page,TrustedAccessContext a,Instant now){
  List<Map<String,Object>> items=(List<Map<String,Object>>)page.get("items");
  Map<UUID,String> found=Map.of();
  if(phones!=null&&a.capabilities().contains(PatientAttributeService.READ)&&!items.isEmpty()){
   List<UUID> ids=new ArrayList<>();for(var m:items)ids.add(UUID.fromString((String)m.get("patientId")));
   try{found=phones.read(a,ids,now);}catch(RuntimeException refusedOrUnavailable){found=Map.of();}
  }
  for(var m:items)m.put("phone",found.get(UUID.fromString((String)m.get("patientId"))));
  return page;
 }
 private volatile org.medicuria.registration.api.RecordedDeaths recordedDeaths=org.medicuria.registration.api.RecordedDeaths.NONE;
 /** What stops the medicine orders when a death is marked on the identity record. */
 public PatientRegistryHttpHandler recordedDeaths(org.medicuria.registration.api.RecordedDeaths d){this.recordedDeaths=Objects.requireNonNull(d);return this;}
 private volatile org.medicuria.registration.api.EmergencyArrivals emergencyArrivals=org.medicuria.registration.api.EmergencyArrivals.NONE;
 /** Who came as an emergency, for the button that puts people without a name on the list of identities to complete. */
 public PatientRegistryHttpHandler emergencyArrivals(org.medicuria.registration.api.EmergencyArrivals e){this.emergencyArrivals=Objects.requireNonNull(e);return this;}
 private volatile org.medicuria.registration.api.MergedRecords mergedRecords=org.medicuria.registration.api.MergedRecords.NONE;
 /** Wires who is told of a merge, its reversal and a record given to the other patient. */
 public PatientRegistryHttpHandler mergedRecords(org.medicuria.registration.api.MergedRecords m){this.mergedRecords=Objects.requireNonNull(m);return this;}
 /** After the commit: prescriptions in force are assessed again with the allergies the record now holds. */
 private void committed(TrustedAccessContext a,UUID command,Instant now,Collection<UUID> patients){
  for(UUID p:patients)try{mergedRecords.committed(a,command,p,now);}catch(RuntimeException later){/* the prescriptions stay in the reassessment list */}
 }
 private volatile PatientLookupAutoIndex autoIndex;
 /** Keeps name search current: told of every admitted request, after it has been answered. Null leaves indexing to the manual route. */
 public PatientRegistryHttpHandler autoIndexing(PatientLookupAutoIndex index){this.autoIndex=index;return this;}
 /** Without a proof signer every identity-proof request is refused. */
 public PatientRegistryHttpHandler(BearerAdmission bearer,ScopedConnections connections,Posture posture,Clock clock,byte[] serverFingerprintKey){
  this(bearer,connections,posture,clock,serverFingerprintKey,null,PatientIdentityProofService.NO_IDENTIFIERS);
 }
 public PatientRegistryHttpHandler(BearerAdmission bearer,ScopedConnections connections,Posture posture,Clock clock,byte[] serverFingerprintKey,IdentityProofSigner proofSigner,PatientIdentityProofService.IdentifierCheck identifiers){
  this(bearer,connections,posture,clock,serverFingerprintKey,proofSigner,identifiers,null);
 }
 public PatientRegistryHttpHandler(BearerAdmission bearer,ScopedConnections connections,Posture posture,Clock clock,byte[] serverFingerprintKey,IdentityProofSigner proofSigner,PatientIdentityProofService.IdentifierCheck identifiers,IdentityDocuments documents){
  this.proofSigner=proofSigner;this.identifiers=Objects.requireNonNull(identifiers);this.documents=documents;
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.posture=Objects.requireNonNull(posture);this.clock=Objects.requireNonNull(clock);
  if(serverFingerprintKey==null||serverFingerprintKey.length<32)throw new IllegalArgumentException("server fingerprint key required");
  this.fingerprintKey=serverFingerprintKey.clone();
 }

 /**
  * Adds identityDocuments and identityDocumentsStatus to a patient read. The documents are shown only to a holder of patient:attribute-read who has the
  * patient in care scope; otherwise the list is null and the status says why (refused, outside_care_scope, unavailable). The demographics read is unaffected.
  */
 private void attachDocuments(Map<String,Object> out,TrustedAccessContext a,UUID patient,Instant now){
  List<Map<String,Object>> list=null;String status;
  if(documents==null)status="unavailable";
  else try{list=documents.read(a,patient,now);status="available";}
  catch(PatientIdentityJdbc.Refused r){status=switch(r.code()){case "permission_denied"->"refused";case "outside_care_scope"->"outside_care_scope";default->"unavailable";};}
  catch(RuntimeException e){status="unavailable";}
  out.put("identityDocuments",list);out.put("identityDocumentsStatus",status);
 }

 /** Strict flat JSON object: see StrictJson (kept here so existing callers keep working). */
 public static Map<String,Object> parse(byte[] raw){return org.medicuria.http.StrictJson.parse(raw);}
 private static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 private static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(json(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return json(o.toString());
 }
 private static UUID uuid(Object v){
  if(!(v instanceof String s)||!UUID_RE.matcher(s).matches())throw new IllegalArgumentException("uuid");return UUID.fromString(s);
 }
 private static String text(Map<String,Object> b,String k,boolean required){
  Object v=b.get(k);if(v==null){if(required)throw new IllegalArgumentException(k);return null;}
  if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;
 }
 private static long number(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long n)||n<1)throw new IllegalArgumentException(k);return n;}
 private static int whole(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long n)||n<0||n>100000)throw new IllegalArgumentException(k);return n.intValue();}
 private static void allow(Map<String,Object> b,String... keys){if(!Set.of(keys).containsAll(b.keySet()))throw new IllegalArgumentException("unknown field");}
 private static RegistrationDraft draft(Map<String,Object> b){
  Object age=b.get("estimatedAgeYears");
  if(age!=null&&!(age instanceof Long))throw new IllegalArgumentException("age");
  String dob=text(b,"dateOfBirth",false);
  Boolean cleared=b.get("duplicateReviewCleared") instanceof Boolean x?x:Boolean.FALSE;
  return new RegistrationDraft(text(b,"legalName",false),dob==null?null:LocalDate.parse(dob),age==null?null:Math.toIntExact((Long)age),
   RegistrationDraft.BirthInformation.valueOf(text(b,"birthInformation",true)),text(b,"language",true),cleared,RegistrationDraft.AdministrativeSex.fromCode(text(b,"administrativeSex",false)));
 }
 private byte[] fingerprint(UUID command,RegistrationDraft d,RegistrationIdentityDocument document){
  try{
   var mac=javax.crypto.Mac.getInstance("HmacSHA256");mac.init(new javax.crypto.spec.SecretKeySpec(fingerprintKey,"HmacSHA256"));
   return mac.doFinal((command+"|"+d.legalName()+"|"+d.dateOfBirth()+"|"+d.estimatedAgeYears()+"|"+d.birthInformation()+"|"+d.language()+"|"+RegistrationDraft.AdministrativeSex.codeOf(d.administrativeSex())+document.fingerprint()).getBytes(StandardCharsets.UTF_8));
  }catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }

 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;case "not_found"->404;
   case "stale_revision","command_id_reused","conflict","already_decided","stale_merge_basis","open_work","patient_merged","patient_deceased","not_provisional","verified_requires_correction","maker_checker_same_person","not_merged","survivor_merged_elsewhere","stale_impact_preview","evidence_mismatch","provisional_reason_required","registrar_unknown","verifier_unknown","second_person_required","proof_expired","proof_revoked","evidence_kind_not_accepted","document_type_not_accepted","verified_identity_required","code_not_active","identifier_in_use"->409;
   case "invalid_reason","invalid_evidence","implausible_birth_date","administrative_sex_required","identity_document_required","identity_document_number_required","issuer_required","invalid_value","invalid_limit","invalid_cursor","invalid_lookup","same_patient","constraint_violation","invalid_impact_digest","not_a_party","invalid_settings","send_change_alone","day_step_not_in_plan"->422; // invalid_settings: a settings change outside its bounds; day_step_not_in_plan: no such step in the day plan now
   default->503;
  };
 }

 /**
  * One request: route, method, refused headers, size, bearer, body, then the service of that route.
  * An unknown query key or body field is refused, so a mistyped filter never widens a read.
  */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   URI uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean merge=m.group(1)!=null,decision=m.group(3)!=null;UUID patient=m.group(4)==null?null:UUID.fromString(m.group(4));String sub=m.group(5);
   String method=x.getRequestMethod();
   boolean changes="change-history".equals(sub),cand=changes||"duplicate-candidates".equals(sub), // both: one record, GET only, no query
lineage="lineage".equals(sub),unmerge=m.group(6)!=null,queue="merge-queue".equals(m.group(9)),dayPlan="reception-day-plan".equals(m.group(9)),settings="identity-proof-settings".equals(m.group(9))||"reception-settings".equals(m.group(9))||dayPlan,reception="reception-settings".equals(m.group(9)),toList="provisional-worklist".equals(m.group(9))&&method.equals("POST"),listing=m.group(9)!=null&&!toList&&!(settings&&method.equals("POST")),item=m.group(10)!=null;
   boolean preview="unmerge-preview".equals(sub),deathMark="death-mark".equals(sub);
   boolean isWrite=merge||unmerge||item||settings||toList?(method.equals("POST")):listing?false:(patient==null?method.equals("POST")&&uri.getRawQuery()==null:sub!=null&&!cand&&!lineage&&!preview&&method.equals("POST"));
   boolean isRead=!merge&&!unmerge&&!item&&method.equals("GET")&&(listing||sub==null||cand||lineage||preview||deathMark);
   if(!isWrite&&!isRead){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   Map<String,Object> body=null;
   if(isWrite){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(Integer.parseInt(len.get(0))>8192){send(x,413,ClinicalResponse.problem(413,"too_large"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   if(isWrite){
    byte[] raw=x.getRequestBody().readNBytes(8193);
    if(raw.length>8192||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    // The reception settings are one form of more than 16 fields with lists of up to 4000 characters; every other body keeps the shared bounds.
    try{body=reception?org.medicuria.http.StrictJson.parse(raw,40,4000):parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var svc=new PatientIdentityJdbc(connections.forActor(a),mergedRecords);
   try{
    if(deathMark){
     var marks=new PatientDeathMarks(connections.forActor(a),recordedDeaths);
     if(isRead){if(uri.getRawQuery()!=null)throw new IllegalArgumentException("query");send(x,200,render(marks.read(a,patient)),rid);return;}
     allow(body,"commandId","expectedRevision","deceased","reason","occurredAt");
     if(!(body.get("deceased") instanceof Boolean dead))throw new IllegalArgumentException("deceased");
     String at=text(body,"occurredAt",false);
     var o=marks.change(a,uuid(body.get("commandId")),patient,Math.toIntExact(whole(body,"expectedRevision")),dead,text(body,"reason",true),at==null?null:Instant.parse(at),now);
     send(x,o.replayed()?200:201,"{\"deceased\":"+o.deceased()+",\"revision\":"+o.revision()+",\"replay\":"+o.replayed()+"}",rid);return;
    }
    if(isRead&&(queue||lineage)){if(uri.getRawQuery()!=null)throw new IllegalArgumentException("query");send(x,200,render(queue?svc.mergeQueue(a):svc.lineage(a,patient)),rid);return;}
    var reversal=new PatientMergeReversal(connections.forActor(a),mergedRecords);var proofs=new PatientIdentityProofService(connections.forActor(a),proofSigner,identifiers);
    if(isRead&&"provisional-worklist".equals(m.group(9))){
     // Keyset paging: limit 1..200 (default 200, as before paging), after = the previous page's nextCursor. Any other key is refused; a bad value is 422.
     int limit=PatientIdentityProofService.DEFAULT_PROVISIONAL;String after=null;String q=uri.getRawQuery();
     if(q!=null)for(String kv:q.split("&",-1)){int e=kv.indexOf('=');if(e<1)throw new IllegalArgumentException("query");String k=kv.substring(0,e),v=kv.substring(e+1);
      if(k.equals("limit")){if(!v.matches("[0-9]{1,4}"))throw new PatientIdentityJdbc.Refused("invalid_limit");limit=Integer.parseInt(v);}
      else if(k.equals("after"))after=v;else throw new IllegalArgumentException("query");}
     send(x,200,render(proofs.unreconciled(a,limit,after)),rid);return;
    }
    if(toList){
     if(uri.getRawQuery()!=null)throw new IllegalArgumentException("query");
     allow(body,"commandId");
     var o=proofs.listUnidentified(a,uuid(body.get("commandId")),emergencyArrivals,now);
     send(x,200,"{\"recorded\":"+o.recorded()+",\"more\":"+o.more()+"}",rid);return;
    }
    if(isRead&&"names".equals(m.group(9))){
     // One list, one read: exactly one key, 1 to 50 distinct ids. Ids the caller may not see are left out, never named.
     String q=uri.getRawQuery();if(q==null||!q.startsWith("ids="))throw new IllegalArgumentException("query");
     // Phones and URL builders write the comma as %2C; both spellings are the same list.
     String[] parts=q.substring(4).split(",|%2[Cc]",-1);if(parts.length>PatientIdentityJdbc.MAX_NAMES)throw new IllegalArgumentException("ids");
     Set<UUID> ids=new LinkedHashSet<>();for(String v:parts)ids.add(uuid(v));
     send(x,200,render(svc.names(a,ids)),rid);return;
    }
    if(isRead&&(listing||preview)){
     if(uri.getRawQuery()!=null)throw new IllegalArgumentException("query");
     if(dayPlan){send(x,200,render(ReceptionDayPlan.read(connections.forActor(a),a,today(a,now))),rid);return;}
     if(settings){send(x,200,render(reception?ReceptionSettings.read(connections.forActor(a),a):IdentityProofSettings.read(connections.forActor(a),a)),rid);return;}
     if("counts".equals(m.group(9))){send(x,200,render(svc.counts(a)),rid);return;}
     if("duplicate-pairs".equals(m.group(9))){send(x,200,render(svc.duplicatePairs(a)),rid);return;}
     send(x,200,render(preview?reversal.preview(a,patient):"reversal-items".equals(m.group(9))?reversal.worklist(a):proofs.unreconciled(a)),rid);return;
    }
    if(dayPlan){ // My workday, Mark done: the step is named by its time; the person and the day come from the session and the hospital's clock
     allow(body,"commandId","stepTime");
     LocalDate day=today(a,now);String step=text(body,"stepTime",true);
     boolean replay=ReceptionDayPlan.done(connections.forActor(a),a,uuid(body.get("commandId")),step,day,now);
     send(x,200,"{\"stepTime\":"+json(step)+",\"replay\":"+replay+"}",rid);return;
    }
    if(settings&&reception){ // reception desk settings: lists are code|English|French lines (StrictJson bodies are flat)
     allow(body,"commandId","expectedVersion","pointBlocks","pointFloors","pointDepartments","defaultRegistrationLanguage","stockRequestsScreen","frenchWording","unsavedChangesWarning","displayLocaleFr","displayLocaleEn","reasonCode",
      "noAnswerButton","panelVisitType","emergencyMark","reviewQuestionRow","phonePointPicker","teamView","consentRemindersOnTasks","defaultTaskWard","defaultTaskKind","recordsOfficeRole",
      "appointmentPreparationFr","appointmentPreparationEn","dayPlan","workdayGateScan","installationType","identityDocumentType","patientNumberPrefix","patientNumberDigits","patientSearchesPerMinute");
     // V1156: every choice is optional in the body; one left out keeps the value in force.
     Map<String,String> screen=new LinkedHashMap<>();
     for(var o:ReceptionSettings.ScreenOption.values())if(body.containsKey(o.field()))screen.put(o.field(),text(body,o.field(),true));
     var o=ReceptionSettings.change(connections.forActor(a),a,uuid(body.get("commandId")),new ReceptionSettings(whole(body,"expectedVersion"),
      // One value can be changed alone: a list or the language left out (null) keeps the one in force too.
      body.containsKey("pointBlocks")?text(body,"pointBlocks",true):null,body.containsKey("pointFloors")?text(body,"pointFloors",true):null,
      body.containsKey("pointDepartments")?text(body,"pointDepartments",true):null,body.containsKey("defaultRegistrationLanguage")?text(body,"defaultRegistrationLanguage",true):null,
      // V1150: optional in the body so older admin screens keep working; absent (null) keeps the value in force.
      body.containsKey("stockRequestsScreen")?text(body,"stockRequestsScreen",true):null,body.containsKey("frenchWording")?text(body,"frenchWording",true):null,
      // V1151: same rule, absent keeps the value in force.
      body.containsKey("unsavedChangesWarning")?text(body,"unsavedChangesWarning",true):null,body.containsKey("displayLocaleFr")?text(body,"displayLocaleFr",true):null,
      body.containsKey("displayLocaleEn")?text(body,"displayLocaleEn",true):null,screen),text(body,"reasonCode",true),now);
     send(x,200,"{\"version\":"+o.revision()+",\"replay\":"+o.replayed()+"}",rid);return;
    }
    if(settings){
     allow(body,"commandId","expectedVersion","verifiedDays","provisionalDays","presentMinutes","intakeMinutes","verifiedPurposes","evidenceKinds","documentTypes","registrarMayProve","reasonCode");
     long seen=whole(body,"expectedVersion");
     // V1401: optional, so that a screen loaded before the release keeps working; absent keeps the value in force.
     Object alone=body.containsKey("registrarMayProve")?body.get("registrarMayProve"):IdentityProofSettings.read(connections.forActor(a),a).get("registrarMayProve");
     if(!(alone instanceof Boolean mayProve))throw new IllegalArgumentException("registrarMayProve");
     var o=IdentityProofSettings.change(connections.forActor(a),a,uuid(body.get("commandId")),new IdentityProofSettings(seen,whole(body,"verifiedDays"),whole(body,"provisionalDays"),whole(body,"presentMinutes"),whole(body,"intakeMinutes"),
      text(body,"verifiedPurposes",false),text(body,"evidenceKinds",true),text(body,"documentTypes",false),mayProve),text(body,"reasonCode",true),now);
     boolean waits=!o.replayed()&&o.revision()==seen;
     send(x,waits?202:200,"{\"version\":"+o.revision()+",\"replay\":"+o.replayed()+",\"waiting\":"+waits+"}",rid);return;
    }
    if(unmerge&&m.group(8)==null){
     allow(body,"commandId","sourcePatientId","evidenceRef","impactDigest");
     var q=reversal.request(a,uuid(body.get("commandId")),UUID.randomUUID(),uuid(body.get("sourcePatientId")),text(body,"evidenceRef",true),text(body,"impactDigest",true),now);
     send(x,q.replayed()?200:201,"{\"requestId\":"+json(q.requestId().toString())+",\"status\":\"PENDING\",\"replay\":"+q.replayed()+"}",rid);return;
    }
    if(unmerge){
     allow(body,"commandId","approve","reasonCode","impactDigest");
     if(!(body.get("approve") instanceof Boolean ap))throw new IllegalArgumentException("approve");
     var d=reversal.decide(a,uuid(body.get("commandId")),UUID.fromString(m.group(7)),ap,text(body,"reasonCode",true),text(body,"impactDigest",ap),now);
     if(ap)committed(a,uuid(body.get("commandId")),now,svc.pairOf(uuid(body.get("commandId"))));
     send(x,200,"{\"status\":"+json(ap?"APPROVED":"REJECTED")+",\"revision\":"+d.revision()+",\"replay\":"+d.replayed()+"}",rid);return;
    }
    if(item){
     UUID id=UUID.fromString(m.group(11));PatientIdentityJdbc.Outcome o;
     if("proposal".equals(m.group(12))){
      allow(body,"commandId","expectedVersion","patientId","evidenceRef");
      o=reversal.propose(a,uuid(body.get("commandId")),id,number(body,"expectedVersion"),uuid(body.get("patientId")),text(body,"evidenceRef",true),now);
     }else{
      allow(body,"commandId","expectedVersion","approve","reasonCode");
      if(!(body.get("approve") instanceof Boolean ap))throw new IllegalArgumentException("approve");
      o=reversal.confirm(a,uuid(body.get("commandId")),id,number(body,"expectedVersion"),ap,text(body,"reasonCode",true),now);
      if(ap)committed(a,uuid(body.get("commandId")),now,svc.pairOf(uuid(body.get("commandId"))));
     }
     send(x,200,"{\"version\":"+o.revision()+",\"replay\":"+o.replayed()+"}",rid);return;
    }
    if("identity-proofs".equals(sub)){
     allow(body,"commandId","purpose","evidenceKind","evidenceRef","legalName","dateOfBirth","identifierCode","identifierValue","guardianRelation","documentType");
     String dob=text(body,"dateOfBirth",false);
     var p=proofs.issue(a,uuid(body.get("commandId")),patient,text(body,"purpose",true),new PatientIdentityProofService.Evidence(text(body,"evidenceKind",true),text(body,"evidenceRef",false),text(body,"legalName",false),
      dob==null?null:LocalDate.parse(dob),text(body,"identifierCode",false),text(body,"identifierValue",false),text(body,"guardianRelation",false),text(body,"documentType",false)),now);
     Map<String,Object> o=new LinkedHashMap<>();o.put("proofId",p.proofId());o.put("patientId",patient);o.put("purpose",p.purpose());o.put("assurance",p.assurance());o.put("presentBy",p.presentBy());o.put("validUntil",p.validUntil());o.put("token",p.token());o.put("replay",p.replayed());
     send(x,p.replayed()?200:201,render(o),rid);return;
    }
    if("provisional-reason".equals(sub)){
     allow(body,"commandId","reason","motherPatientId","noteRef");
     var o=proofs.recordReason(a,uuid(body.get("commandId")),patient,text(body,"reason",true),body.get("motherPatientId")==null?null:uuid(body.get("motherPatientId")),text(body,"noteRef",false),now);
     send(x,200,"{\"revision\":"+o.revision()+",\"replay\":"+o.replayed()+"}",rid);return;
    }
    if(isRead&&patient==null){
     // order=recent: reception Patients list, newest registration first, optional status=PROVISIONAL|VERIFIED|MERGED. No names in the URL.
     int limit=25;String after=null,order=null,status=null;String q=uri.getRawQuery();
     if(q!=null)for(String kv:q.split("&",-1)){int e=kv.indexOf('=');if(e<1)throw new IllegalArgumentException("query");String k=kv.substring(0,e),v=kv.substring(e+1);
      if(k.equals("limit")&&v.matches("[0-9]{1,3}"))limit=Integer.parseInt(v);else if(k.equals("after")&&v.matches("[A-Za-z0-9_-]{1,120}"))after=v;
      else if(k.equals("order")&&v.equals("recent"))order=v;else if(k.equals("status")&&v.matches("PROVISIONAL|VERIFIED|MERGED"))status=v;else throw new IllegalArgumentException("query");}
     if(status!=null&&order==null)throw new IllegalArgumentException("query"); // the status filter is only defined on the recent list
     send(x,200,render(order==null?svc.page(a,limit,after):attachPhones(svc.recentPage(a,limit,after,status),a,now)),rid);return;
    }
    if(isRead&&cand){if(uri.getRawQuery()!=null)throw new IllegalArgumentException("query");send(x,200,render(changes?changeHistory(svc,a,patient,now):duplicates(svc,a,patient,20,now)),rid);return;}
    if(isRead){Map<String,Object> out=new LinkedHashMap<>(svc.read(a,patient));attachDocuments(out,a,patient,now);if(new PatientExistence(connections.forActor(a)).deceased(a,patient))out.put("deceased",true);send(x,200,render(out),rid);return;}
    if(patient==null&&!merge){ // register
     allow(body,"commandId","legalName","dateOfBirth","estimatedAgeYears","birthInformation","language","duplicateReviewCleared","administrativeSex",
      "identityDocumentType","identityDocumentNumber","identityDocumentIssuer","identityDocumentLater");
     UUID command=uuid(body.get("commandId"));RegistrationDraft d=draft(body);UUID newPatient=UUID.randomUUID();
     var document=new RegistrationIdentityDocument(text(body,"identityDocumentType",false),text(body,"identityDocumentNumber",false),text(body,"identityDocumentIssuer",false),text(body,"identityDocumentLater",false));
     var cmd=new RegistrationCommand(newPatient,command,rid,fingerprint(command,d,document),d,now);
     // The document is kept with the registration (same transaction, same command id), so a retry after a lost reply adds neither a patient nor a document.
     var attributes=patientPhones==null?null:patientPhones.apply(a);
     RegistrationJdbc.DocumentStore store=attributes==null?null:(c,p,doc)->attributes.addAtRegistration(c,a,command,p,doc,now);
     var r=new RegistrationJdbc(connections.forActor(a)).create(a,cmd,posture.facilityActive(a),posture.shiftValid(a,now),posture.grantsCurrent(a,now),false,now,document,store);
     switch(r.state()){
      case COMMITTED->send(x,201,"{\"patientId\":"+json(r.patientId().toString())+",\"patientNumber\":"+json(r.patientNumber())+",\"identityStatus\":\"PROVISIONAL\",\"revision\":1}",rid);
      case REPLAYED->send(x,200,"{\"patientId\":"+json(r.patientId().toString())+",\"patientNumber\":"+json(r.patientNumber())+",\"replay\":true}",rid);
      case CONFLICT->send(x,409,ClinicalResponse.problem(409,"command_id_reused"),rid);
      case REJECTED->send(x,403,ClinicalResponse.problem(403,"registration_refused"),rid);
      case SEX_REQUIRED->send(x,422,ClinicalResponse.problem(422,"administrative_sex_required"),rid);
      case IDENTITY_DOCUMENT_REQUIRED->send(x,422,ClinicalResponse.problem(422,"identity_document_required"),rid);
      default->send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);
     }
     return;
    }
    PatientIdentityJdbc.Outcome out;
    if(merge&&!decision){
     allow(body,"commandId","sourcePatientId","targetPatientId","evidenceRef");
     var requested=svc.requestMerge(a,uuid(body.get("commandId")),UUID.randomUUID(),uuid(body.get("sourcePatientId")),uuid(body.get("targetPatientId")),text(body,"evidenceRef",true),now);
     // The receipt describes the request as recorded (PENDING), also when it has been decided since; lineage shows the current state.
     send(x,requested.replayed()?200:201,"{\"requestId\":"+json(requested.requestId().toString())+",\"status\":\"PENDING\",\"replay\":"+requested.replayed()+"}",rid);return;
    }
    if(decision){
     allow(body,"commandId","approve","reasonCode","openWorkSeen");
     if(!(body.get("approve") instanceof Boolean ap))throw new IllegalArgumentException("approve");
     if(body.get("openWorkSeen")!=null&&!(body.get("openWorkSeen") instanceof Boolean))throw new IllegalArgumentException("openWorkSeen");
     out=svc.decideMerge(a,uuid(body.get("commandId")),UUID.fromString(m.group(2)),ap,text(body,"reasonCode",true),Boolean.TRUE.equals(body.get("openWorkSeen")),now);
     if(ap)committed(a,uuid(body.get("commandId")),now,svc.pairOf(uuid(body.get("commandId"))));
     send(x,200,"{\"status\":"+json(ap?"APPROVED":"REJECTED")+",\"revision\":"+out.revision()+",\"replay\":"+out.replayed()+"}",rid);return;
    }
    if("demographics".equals(sub)){
     allow(body,"commandId","expectedRevision","correction","reasonCode","legalName","dateOfBirth","estimatedAgeYears","birthInformation","language","administrativeSex");
     boolean corr=body.get("correction") instanceof Boolean c&&c;
     Map<String,Object> forDraft=new LinkedHashMap<>(body);forDraft.put("duplicateReviewCleared",Boolean.TRUE);
     out=svc.changeDemographics(a,uuid(body.get("commandId")),patient,number(body,"expectedRevision"),draft(forDraft),corr,text(body,"reasonCode",true),now);
    }else{
     allow(body,"commandId","expectedRevision","evidenceRef");
     out=svc.verifyIdentity(a,uuid(body.get("commandId")),patient,number(body,"expectedRevision"),text(body,"evidenceRef",true),now);
    }
    send(x,200,"{\"revision\":"+out.revision()+",\"replay\":"+out.replayed()+"}",rid);
   }catch(PatientIdentityJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(IllegalArgumentException|java.time.DateTimeException|ArithmeticException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }finally{
    var index=autoIndex;
    if(index!=null)index.request(a,isWrite);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
