package org.medicuria.medication;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Drug-drug interaction screening: the mechanism only. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * This class holds NO interaction pair, severity or reason. The content is the hospital's reviewed source, stored as the governed configuration kind {@link #KIND}
 * (maker-checker through {@link MedicationConfig}). Its shape:
 * <pre>{"pairs":[{"a":[formulary entry ids],"b":[formulary entry ids],"severity":"CONTRAINDICATED|MAJOR|MODERATE|MINOR","code":"A_REVIEWED_CODE","action":"BLOCK|OVERRIDE_REQUIRED|INFORM"}],
 *  "overrideReasonCodes":["A_REVIEWED_REASON", ...]}</pre>
 * A pair matches when the order's formulary entry is in one side and another AUTHORIZED or HELD order of the same patient is in the other side. What a match does is the content's
 * "action", never decided here: BLOCK stops the order, OVERRIDE_REQUIRED needs a reviewed override reason (and medication:override), INFORM is shown and recorded.
 * With no ACTIVE content the answer is NOT_CONFIGURED: nothing was checked, and the person acting must acknowledge that in so many words ({@link #ACK_NOT_CONFIGURED}). It is never a pass.
 */
final class MedicationInteractions {
 private MedicationInteractions(){}
 static final String KIND="M08_INTERACTION_CONTENT";
 static final String ACK_NOT_CONFIGURED="SCREENING_NOT_CONFIGURED";
 static final String STAGE_PRESCRIBE="PRESCRIBE",STAGE_PHARMACY="PHARMACY_VERIFY";
 static final Set<String> SEVERITIES=Set.of("CONTRAINDICATED","MAJOR","MODERATE","MINOR"),ACTIONS=Set.of("BLOCK","OVERRIDE_REQUIRED","INFORM");
 static final int MAX_PAIRS=5000;
 /** A proposal of this list may be longer than every other body: 5,000 pairs of two medicines are about 1.1 MB. The database writes the same list a little longer (spaces), hence the second value. */
 static final int MAX_LIST_BODY=1_500_000,MAX_LIST_STORED=1_650_000;
 private static final Pattern UUID_TEXT=Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

 record Pair(Set<UUID> a,Set<UUID> b,String severity,String code,String action){}
 record Content(int version,String hash,List<Pair> pairs,List<String> overrideReasonCodes){}
 record Other(UUID orderId,UUID entryId,String display){}
 record Finding(String code,String severity,String action,List<Other> with){}
 /** status: NOT_CONFIGURED, CLEAR or FINDINGS. */
 record Screen(String status,Content content,List<Finding> findings){
  boolean blocked(){return findings.stream().anyMatch(f->"BLOCK".equals(f.action()));}
  boolean overrideNeeded(){return findings.stream().anyMatch(f->"OVERRIDE_REQUIRED".equals(f.action()));}
 }

 private static void refuseUnless(boolean ok){if(!ok)throw new SafetyRefused("invalid_config");}
 private static Set<UUID> ids(Object o){
  refuseUnless(o instanceof List<?> l&&!l.isEmpty()&&l.size()<=500);
  Set<UUID> out=new LinkedHashSet<>();
  for(Object x:(List<?>)o){refuseUnless(x instanceof String s&&UUID_TEXT.matcher(s).matches());refuseUnless(out.add(UUID.fromString((String)x)));}
  return out;
 }
 /** Shape validation only. Whether a pair is clinically right is the content owner's reviewed decision. */
 static void validate(Map<String,Object> p){parse(0,"0".repeat(64),p);}
 /** Reads reviewed interaction content and refuses anything malformed. Content that cannot be read stops the screening; it never means "no interaction". */
 static Content parse(int version,String hash,Map<String,Object> p){
  refuseUnless(p!=null&&Set.of("pairs","overrideReasonCodes").equals(p.keySet()));
  refuseUnless(p.get("pairs") instanceof List<?> l&&!l.isEmpty()&&l.size()<=MAX_PAIRS);
  List<Pair> pairs=new ArrayList<>();
  for(Object o:(List<?>)p.get("pairs")){
   refuseUnless(o instanceof Map<?,?> m&&Set.of("a","b","severity","code","action").equals(m.keySet()));
   Map<?,?> m=(Map<?,?>)o;
   refuseUnless(m.get("severity") instanceof String s&&SEVERITIES.contains(s));
   refuseUnless(m.get("action") instanceof String s2&&ACTIONS.contains(s2));
   refuseUnless(m.get("code") instanceof String c&&MedicationModel.REASON.matcher(c).matches());
   pairs.add(new Pair(ids(m.get("a")),ids(m.get("b")),(String)m.get("severity"),(String)m.get("code"),(String)m.get("action")));
  }
  refuseUnless(p.get("overrideReasonCodes") instanceof List<?> codes&&codes.size()<=64&&codes.stream().allMatch(x->x instanceof String s&&MedicationModel.REASON.matcher(s).matches())&&new HashSet<>(codes).size()==codes.size());
  @SuppressWarnings("unchecked") List<String> reasons=List.copyOf((List<String>)p.get("overrideReasonCodes"));
  return new Content(version,hash,List.copyOf(pairs),reasons);
 }
 /** The JSON of a list as sent or as the database wrote it. Throws IllegalArgumentException for text over the limits of this list or malformed. */
 static Object read(byte[] raw){return SafetyJson.parse(raw,MAX_LIST_STORED,MAX_PAIRS);}
 @SuppressWarnings("unchecked")
 static Optional<Content> active(Connection c,UUID tenant) throws SQLException {
  var row=SafetySql.one(c,"SELECT config_version,payload_hash,payload::text FROM medication_governed_config WHERE tenant_id=? AND config_kind=? AND status='ACTIVE'",r->new Object[]{r.getInt(1),r.getString(2),r.getString(3)},tenant,KIND);
  if(row.isEmpty())return Optional.empty();
  try{return Optional.of(parse((Integer)row.get()[0],(String)row.get()[1],(Map<String,Object>)read(((String)row.get()[2]).getBytes(java.nio.charset.StandardCharsets.UTF_8))));}
  catch(SafetyRefused|ClassCastException|IllegalArgumentException e){throw new SafetyRefused("interaction_content_unavailable");}   // an approved version that no longer parses is never read as "no content"
 }
 /** Other AUTHORIZED or HELD orders of the patient, and of a record merged into it, at their current version. */
 static List<Other> others(Connection c,TrustedAccessContext a,UUID patient,UUID order) throws SQLException {
  return SafetySql.query(c,"SELECT o.order_id,v.formulary_entry_id,v.medication_display FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version WHERE o.tenant_id=? AND o.patient_id IN "+org.medicuria.registration.PatientMergeReversal.CHART+" AND o.status IN ('AUTHORIZED','HELD') AND o.order_id<>? ORDER BY o.order_id",
   r->new Other(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3)),a.tenantId(),patient,order);
 }
 static UUID entryOf(Connection c,TrustedAccessContext a,UUID order,int version) throws SQLException {
  return SafetySql.one(c,"SELECT formulary_entry_id FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND version=?",r->r.getObject(1,UUID.class),a.tenantId(),order,version).orElseThrow(()->new SafetyRefused("not_found"));
 }
 /** Pure: the findings for one order's entry against the patient's other orders. */
 static Screen evaluate(Optional<Content> content,UUID entry,List<Other> others){
  if(content.isEmpty())return new Screen("NOT_CONFIGURED",null,List.of());
  List<Finding> found=new ArrayList<>();
  for(Pair p:content.get().pairs()){
   List<Other> with=new ArrayList<>();
   for(Other o:others){
    boolean hit=(p.a().contains(entry)&&p.b().contains(o.entryId()))||(p.b().contains(entry)&&p.a().contains(o.entryId()));
    if(hit)with.add(o);
   }
   if(!with.isEmpty())found.add(new Finding(p.code(),p.severity(),p.action(),List.copyOf(with)));
  }
  return new Screen(found.isEmpty()?"CLEAR":"FINDINGS",content.get(),List.copyOf(found));
 }
 static Screen screen(Connection c,TrustedAccessContext a,UUID patient,UUID order,int version) throws SQLException {
  return evaluate(active(c,a.tenantId()),entryOf(c,a,order,version),others(c,a,patient,order));
 }
 /**
  * The decision rule, shared by prescribing and pharmacy review. Throws the refusal; returns normally when the person may go on.
  * ack must be {@link #ACK_NOT_CONFIGURED} when nothing could be checked. overrideReason is required, and allowed, only when a finding asks for one.
  */
 static void enforce(Screen s,TrustedAccessContext a,String ack,String overrideReason){
  if("NOT_CONFIGURED".equals(s.status())){
   if(!ACK_NOT_CONFIGURED.equals(ack))throw new SafetyRefused("interaction_screening_not_acknowledged");
   if(overrideReason!=null)throw new SafetyRefused("override_not_permitted");
   return;
  }
  if(s.blocked())throw new SafetyRefused("interaction_contraindicated");
  if(s.overrideNeeded()){
   if(overrideReason==null)throw new SafetyRefused("interaction_override_required");
   MedicationSupport.need(a,"medication:override");
   if(!s.content().overrideReasonCodes().contains(overrideReason))throw new SafetyRefused("override_not_permitted");
  }else if(overrideReason!=null)throw new SafetyRefused("override_not_permitted");
 }
 private static String findingsJson(Screen s){return SafetyJson.render(findingsList(s));}
 private static List<Object> findingsList(Screen s){
  List<Object> out=new ArrayList<>();
  for(Finding f:s.findings()){
   List<Object> with=new ArrayList<>();
   for(Other o:f.with())with.add(MedicationSupport.map("orderId",o.orderId().toString(),"medication",o.display()));
   out.add(MedicationSupport.map("code",f.code(),"severity",f.severity(),"action",f.action(),"with",with));
  }
  return out;
 }
 static UUID record(Connection c,TrustedAccessContext a,UUID command,UUID order,int version,UUID patient,String stage,Screen s,String overrideReason,Instant now,String auth) throws SQLException {
  UUID id=UUID.randomUUID();
  SafetySql.exec(c,"INSERT INTO medication_interaction_screens (tenant_id,facility_id,screen_id,command_id,order_id,order_version,patient_id,stage,status,content_version,content_hash,findings,not_configured_acknowledged,override_reason_code,screened_by,screened_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,order,version,patient,stage,s.status(),s.content()==null?null:s.content().version(),s.content()==null?null:s.content().hash(),findingsJson(s),"NOT_CONFIGURED".equals(s.status()),s.overrideNeeded()?overrideReason:null,a.actorId(),now,auth);
  return id;
 }
 /** For the screens. Never a decision: the command repeats the screening under the lock. */
 static Map<String,Object> json(Screen s){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("status",s.status());
  m.put("contentVersion",s.content()==null?null:(long)s.content().version());
  m.put("findings",findingsList(s));
  m.put("overrideReasonCodes",s.content()==null?List.of():new ArrayList<Object>(s.content().overrideReasonCodes()));
  m.put("blocked",s.blocked());m.put("overrideRequired",s.overrideNeeded());
  m.put("acknowledgementRequired","NOT_CONFIGURED".equals(s.status()));
  return m;
 }
 /** The latest pharmacy review of this exact order version, or null. */
 static Map<String,Object> latestReview(Connection c,TrustedAccessContext a,UUID order,int version) throws SQLException {
  return SafetySql.one(c,"SELECT status,content_version,override_reason_code,screened_by,screened_at FROM medication_interaction_screens WHERE tenant_id=? AND order_id=? AND order_version=? AND stage='PHARMACY_VERIFY' ORDER BY screened_at DESC LIMIT 1",
   r->{Map<String,Object> m=new LinkedHashMap<>();m.put("status",r.getString(1));int v=r.getInt(2);m.put("contentVersion",r.wasNull()?null:(long)v);m.put("overrideReasonCode",r.getString(3));m.put("reviewedBy",r.getObject(4,UUID.class).toString());m.put("reviewedAt",r.getTimestamp(5).toInstant().toString());return m;},
   a.tenantId(),order,version).orElse(null);
 }
 /**
  * Release gate (M13 asks for a ticket): the order as it is NOW must have been reviewed by the pharmacy on this order version, against the same content version, and the review must
  * cover every finding there is now. A screening that is CLEAR needs no separate review. A BLOCK finding is never released.
  */
 static void requireReviewed(Connection c,TrustedAccessContext a,UUID patient,UUID order,int version) throws SQLException {
  Screen now=screen(c,a,patient,order,version);
  if("CLEAR".equals(now.status()))return;
  if(now.blocked())throw new SafetyRefused("interaction_contraindicated");
  Integer cv=now.content()==null?null:now.content().version();
  var rows=SafetySql.query(c,"SELECT status,content_version,findings::text FROM medication_interaction_screens WHERE tenant_id=? AND order_id=? AND order_version=? AND stage='PHARMACY_VERIFY' ORDER BY screened_at DESC LIMIT 1",
   MedicationInteractions::reviewRow,a.tenantId(),order,version);
  if(rows.isEmpty()||!reviewCovers(now.status(),cv,findingsJson(now),rows.get(0)))throw new SafetyRefused("interaction_review_required");
 }
 /** Decodes one recorded review as {status, content version or null, findings json}. wasNull() must be read straight after getInt(2): it reports on the last column read. */
 static Object[] reviewRow(ResultSet r) throws SQLException {String status=r.getString(1);int v=r.getInt(2);Integer version=r.wasNull()?null:v;return new Object[]{status,version,r.getString(3)};}
 /** True when the recorded review matches the screening as it is now: same status, same content version (both null when no content is installed) and the same findings. */
 static boolean reviewCovers(String nowStatus,Integer nowContentVersion,String nowFindingsJson,Object[] review){
  return nowStatus.equals(review[0])&&Objects.equals(nowContentVersion,review[1])&&parsed(nowFindingsJson).equals(parsed((String)review[2]));
 }
 /** Map equality ignores key order, which jsonb does not keep. */
 private static Object parsed(String json){return SafetyJson.parse(json.getBytes(java.nio.charset.StandardCharsets.UTF_8));}
}
