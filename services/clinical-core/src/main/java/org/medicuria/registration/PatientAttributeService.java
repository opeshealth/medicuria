package org.medicuria.registration;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.text.Normalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.longitudinal.ClinicalCaseCore.Scope;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01 patient attributes and governed codes on PostgreSQL. Identifiers, contacts, addresses and aliases are AES-256-GCM envelopes bound to tenant, facility, patient and attribute;
 * the only other derived value is a keyed HMAC token for identifiers. Identifier systems and contact uses are empty maker-checker configuration: an unknown, proposed or retired code is refused.
 * Name and birth-date search reads the keyed index written by {@link PatientLookupIndexer}; every attempt, including refusals, is written to the append-only search audit.
 * Nothing here formats, validates or issues an identifier (no MRN scheme, no check digit).
 */
public final class PatientAttributeService {
 public static final String READ="patient:attribute-read",WRITE="patient:attribute-write",SEARCH="patient:search",CODE_PROPOSE="patient:attribute-code-propose",CODE_DECIDE="patient:attribute-code-decide";
 public static final int MAX_SEARCH_RESULTS=20;
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9._:-]{1,120}$"),REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private static final List<String> ADDRESS_FIELDS=List.of("line1","line2","locality","region","postalCode","country");
 public record Added(UUID attributeId,boolean replayed){}
 public record CodeResult(UUID codeId,String status,boolean replayed){}
 private final RegistrationJdbc.Connections connections;private final PatientAttributeKeys keys;private final int searchesPerMinute;
 /** @param searchesPerMinute per-actor limit from deployment configuration; zero or less means no limit is configured and search is refused. */
 public PatientAttributeService(RegistrationJdbc.Connections connections,PatientAttributeKeys keys,int searchesPerMinute){
  this.connections=Objects.requireNonNull(connections);this.keys=keys==null?PatientAttributeKeys.UNCONFIGURED:keys;this.searchesPerMinute=searchesPerMinute;
 }
 private static PatientIdentityJdbc.Refused no(String c){return new PatientIdentityJdbc.Refused(c);}
 private interface Work<T>{T run(Connection c)throws SQLException;}
 private <T> T tx(Work<T> w){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw no("unavailable");
   try{T out=w.run(c);c.commit();return out;}
   catch(PatientIdentityJdbc.Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}
    String s=e.getSQLState()==null?"":e.getSQLState();
    throw no(switch(s){case "42501"->"forbidden";case "23505"->"identifier_in_use";case "23514","23503","23502"->"constraint_violation";default->"unavailable";});}
   catch(SecurityException|IllegalStateException e){try{c.rollback();}catch(SQLException ignored){}throw no("unavailable");}
  }catch(SQLException e){throw no("unavailable");}
 }
 private static void need(TrustedAccessContext a,String cap){if(a==null||!a.capabilities().contains(cap))throw no("permission_denied");}
 private void configured(){if(!PatientAttributeKeys.usable(keys))throw no("attributes_not_configured");}
 private static void bind(PreparedStatement s,Object... v)throws SQLException{s.setQueryTimeout(5);for(int i=0;i<v.length;i++){if(v[i] instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,v[i]);}}
 private static int exec(Connection c,String sql,Object... v)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){bind(s,v);return s.executeUpdate();}}
 private static String reason(String r){if(r==null||!REASON.matcher(r).matches())throw no("invalid_reason");return r;}
 private static String clean(String v,int max,boolean required){
  if(v==null||v.isBlank()){if(required)throw no("invalid_value");return null;}
  String t=v.strip();if(t.length()>max||t.chars().anyMatch(Character::isISOControl))throw no("invalid_value");return t;
 }
 private byte[] hmac(String text){
  try{Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(keys.hmacKey(),"HmacSHA256"));return m.doFinal(text.getBytes(StandardCharsets.UTF_8));}
  catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }
 private static String canonical(Map<String,String> m){
  StringBuilder b=new StringBuilder("{");boolean f=true;
  for(var e:new TreeMap<>(m).entrySet()){if(!f)b.append(',');f=false;b.append('"').append(e.getKey()).append("\":\"").append(e.getValue().replace("\\","\\\\").replace("\"","\\\"")).append('"');}
  return b.append('}').toString();
 }
 private static LongitudinalEnvelopeCrypto.Context ctx(TrustedAccessContext a,UUID patient,UUID attribute,String keyId){return new LongitudinalEnvelopeCrypto.Context(new Scope(a.tenantId(),a.facilityId(),patient,attribute),0,keyId);}
 private static void lockMaster(Connection c,UUID patient)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT identity_status,merged_into_patient_id FROM patient_master_index WHERE patient_id=? FOR UPDATE")){
   bind(s,patient);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");if(r.getObject(2)!=null||"MERGED".equals(r.getString(1)))throw no("patient_merged");}
  }
 }
 private static boolean activeCode(Connection c,String kind,String code,boolean[] issuer)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT issuer_required FROM patient_attribute_codes WHERE code_kind=? AND code=? AND status='ACTIVE' FOR SHARE")){
   bind(s,kind,code);try(ResultSet r=s.executeQuery()){if(!r.next())return false;issuer[0]=r.getBoolean(1);return true;}
  }
 }
 private record Prior(UUID patient,UUID attribute,String kind,byte[] fingerprint){}
 private static Prior prior(Connection c,UUID command)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,attribute_id,event_kind,fingerprint FROM patient_attribute_events WHERE command_id=?")){
   bind(s,command);try(ResultSet r=s.executeQuery()){return r.next()?new Prior(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getBytes(4)):null;}
  }
 }
 private static void event(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID attribute,String kind,String reason,byte[] fp,Instant now)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("INSERT INTO patient_attribute_events(tenant_id,facility_id,event_id,command_id,patient_id,attribute_id,event_kind,actor_id,reason_code,fingerprint,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,UUID.randomUUID());s.setObject(4,command);s.setObject(5,patient);s.setObject(6,attribute);s.setString(7,kind);s.setObject(8,a.actorId());s.setString(9,reason);s.setBytes(10,fp);s.setTimestamp(11,Timestamp.from(now));s.executeUpdate();
  }
 }
 private static void outbox(Connection c,TrustedAccessContext a,UUID attribute,long revision,String type,UUID correlation)throws SQLException{
  exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'patient_attribute',?,?,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),attribute,revision,type,correlation);
 }
 private static String codeOf(String v){if(v==null||!CODE.matcher(v).matches())throw no("invalid_value");return v;}

 /** Adds one attribute. Kind IDENTIFIER and CONTACT need an ACTIVE governed code; values are sealed before they reach SQL. */
 public Added add(TrustedAccessContext a,UUID command,UUID patient,String kind,String codeIn,String issuerIn,Map<String,String> fieldsIn,Instant now){
  need(a,WRITE);configured();
  if(command==null||patient==null||kind==null)throw no("invalid_value");
  Map<String,String> payload=new LinkedHashMap<>();String code=null;
  switch(kind){
   case "IDENTIFIER"->{code=codeOf(codeIn);payload.put("value",clean(fieldsIn.get("value"),120,true));String i=clean(issuerIn,120,false);if(i!=null)payload.put("issuer",i);}
   case "CONTACT"->{code=codeOf(codeIn);payload.put("value",clean(fieldsIn.get("value"),200,true));}
   case "ALIAS"->{if(codeIn!=null)throw no("invalid_value");payload.put("value",clean(fieldsIn.get("value"),200,true));}
   // V489: the patient's occupation or profession, as told; free text, sealed like the other values.
   case "OCCUPATION"->{if(codeIn!=null)throw no("invalid_value");payload.put("value",clean(fieldsIn.get("value"),120,true));}
   case "ADDRESS"->{if(codeIn!=null)throw no("invalid_value");for(String f:ADDRESS_FIELDS){String v=clean(fieldsIn.get(f),200,false);if(v!=null)payload.put(f,v);}if(!payload.containsKey("line1")&&!payload.containsKey("locality"))throw no("invalid_value");}
   default->throw no("invalid_value");
  }
  if(!kind.equals("IDENTIFIER")&&issuerIn!=null)throw no("invalid_value");
  String c0=code;String json=canonical(payload);
  byte[] fp=hmac("m01-attr-command-v1|"+a.tenantId()+"|"+a.facilityId()+"|"+patient+"|"+kind+"|"+code+"|"+json);
  return tx(c->{
   lockMaster(c,patient);
   Prior p=prior(c,command);
   if(p!=null){if(!"ADDED".equals(p.kind())||!patient.equals(p.patient())||p.fingerprint()==null||!MessageDigest.isEqual(fp,p.fingerprint()))throw no("command_id_reused");return new Added(p.attribute(),true);}
   byte[] token=null;
   if(c0!=null){
    boolean[] issuerRequired={false};
    if(!activeCode(c,kind.equals("IDENTIFIER")?"IDENTIFIER_SYSTEM":"CONTACT_USE",c0,issuerRequired))throw no("code_not_active");
    if(kind.equals("IDENTIFIER")){
     if(issuerRequired[0]&&!payload.containsKey("issuer"))throw no("issuer_required");
     String norm=Normalizer.normalize(payload.get("value"),Normalizer.Form.NFKC);
     token=hmac("m01-identifier-v1|"+a.tenantId()+"|"+a.facilityId()+"|"+c0+"|"+payload.getOrDefault("issuer","")+"|"+norm);
    }
   }
   UUID id=UUID.randomUUID();var res=keys.envelope();String keyId=res.activeId();
   var env=LongitudinalEnvelopeCrypto.seal(ctx(a,patient,id,keyId),json.getBytes(StandardCharsets.UTF_8),res.activeKey());
   try(PreparedStatement s=c.prepareStatement("INSERT INTO patient_identity_attributes(tenant_id,facility_id,attribute_id,patient_id,attribute_kind,code,identifier_token,envelope_key_id,envelope,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,'ACTIVE',?,?)")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,id);s.setObject(4,patient);s.setString(5,kind);s.setString(6,c0);s.setBytes(7,token);s.setString(8,env.keyId());s.setBytes(9,env.value());s.setObject(10,a.actorId());s.setTimestamp(11,Timestamp.from(now));s.executeUpdate();
   }
   event(c,a,command,patient,id,"ADDED",null,fp,now);outbox(c,a,id,1,"patient.attribute.added",command);
   return new Added(id,false);
  });
 }

 public boolean retire(TrustedAccessContext a,UUID command,UUID attribute,String reasonCode,Instant now){
  need(a,WRITE);String why=reason(reasonCode);if(command==null||attribute==null)throw no("invalid_value");
  return tx(c->{
   UUID patient;String status;
   try(PreparedStatement s=c.prepareStatement("SELECT patient_id,status FROM patient_identity_attributes WHERE attribute_id=?")){bind(s,attribute);try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");patient=r.getObject(1,UUID.class);status=r.getString(2);}}
   lockMaster(c,patient);
   Prior p=prior(c,command);
   if(p!=null){if(!"RETIRED".equals(p.kind())||!attribute.equals(p.attribute()))throw no("command_id_reused");return true;}
   if(!"ACTIVE".equals(status)||exec(c,"UPDATE patient_identity_attributes SET status='RETIRED',retired_by=?,retired_at=?,retire_reason=? WHERE attribute_id=? AND status='ACTIVE'",a.actorId(),now,why,attribute)!=1)throw no("conflict");
   event(c,a,command,patient,attribute,"RETIRED",why,null,now);outbox(c,a,attribute,2,"patient.attribute.retired",command);
   return false;
  });
 }

 /**
  * M01 read and P01 identity card: the patient's active identity documents. Each gives the identifier system (type, with its governed English and French
  * labels), the reference, the issuer when one was recorded, and the steward: the person who recorded it, and when. Needs attribute-read AND the patient in
  * the actor's care scope (no facility-wide bypass). The read is recorded in the append-only attribute events, like {@link #list}.
  */
 public List<Map<String,Object>> identityDocuments(TrustedAccessContext a,UUID patient,Instant now){
  need(a,READ);if(patient==null)throw no("invalid_value");
  if(!a.permittedPatientIds().contains(patient))throw no("outside_care_scope");
  configured();
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_master_index WHERE patient_id=?")){bind(s,patient);try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");}}
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT t.attribute_id,t.code,t.envelope_key_id,t.envelope,t.created_by,t.created_at,k.label_en,k.label_fr FROM patient_identity_attributes t "+
     "LEFT JOIN LATERAL (SELECT label_en,label_fr FROM patient_attribute_codes k WHERE k.code_kind='IDENTIFIER_SYSTEM' AND k.code=t.code AND k.status IN ('ACTIVE','RETIRED') ORDER BY k.decided_at DESC NULLS LAST LIMIT 1) k ON true "+
     "WHERE t.patient_id=? AND t.attribute_kind='IDENTIFIER' AND t.status='ACTIVE' ORDER BY t.created_at,t.attribute_id LIMIT 50")){
    bind(s,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     UUID id=r.getObject(1,UUID.class);String keyId=r.getString(3);
     Map<String,Object> f=PatientRegistryHttpHandler.parse(LongitudinalEnvelopeCrypto.open(ctx(a,patient,id,keyId),new LongitudinalEnvelopeCrypto.Envelope(keyId,r.getBytes(4)),keys.envelope().resolve(keyId)));
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("attributeId",id.toString());m.put("type",r.getString(2));m.put("typeLabelEn",r.getString(7));m.put("typeLabelFr",r.getString(8));
     m.put("reference",f.get("value"));m.put("issuer",f.get("issuer"));
     m.put("stewardId",r.getObject(5,UUID.class).toString());m.put("recordedAt",r.getTimestamp(6).toInstant().toString());
     out.add(m);
    }}
   }
   event(c,a,null,patient,null,"READ",null,null,now);
   return out;
  });
 }

 /** Decrypts the active attributes of one patient and records the read. */
 public List<Map<String,Object>> list(TrustedAccessContext a,UUID patient,Instant now){
  need(a,READ);configured();if(patient==null)throw no("invalid_value");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_master_index WHERE patient_id=?")){bind(s,patient);try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");}}
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT attribute_id,attribute_kind,code,envelope_key_id,envelope,created_at FROM patient_identity_attributes WHERE patient_id=? AND status='ACTIVE' ORDER BY created_at,attribute_id LIMIT 200")){
    bind(s,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     UUID id=r.getObject(1,UUID.class);String keyId=r.getString(4);
     byte[] clear=LongitudinalEnvelopeCrypto.open(ctx(a,patient,id,keyId),new LongitudinalEnvelopeCrypto.Envelope(keyId,r.getBytes(5)),keys.envelope().resolve(keyId));
     Map<String,Object> m=new LinkedHashMap<>();m.put("attributeId",id.toString());m.put("kind",r.getString(2));m.put("code",r.getString(3));m.put("fields",PatientRegistryHttpHandler.parse(clear));m.put("createdAt",r.getTimestamp(6).toInstant().toString());out.add(m);
    }}
   }
   event(c,a,null,patient,null,"READ",null,null,now);
   return out;
  });
 }

 /**
  * The treating clinician's read (owner flow 2026-12-09, step 5): every active attribute of one patient - address, contacts, identity documents,
  * other names and occupation - with the governed English and French label of each contact use and identifier system.
  * It does not stand alone: the only caller is the consultation patient summary (org.medicuria.triage.ConsultationPatientSummaryHttpHandler), which
  * first proves the live care relationship (the patient is in a consultation queue the clinician works, triage:read, current clinical evidence).
  * Here the patient must also be in the actor's verified care scope; there is no facility-wide path. Recorded in the append-only attribute events.
  */
 public List<Map<String,Object>> forCare(TrustedAccessContext a,UUID patient,Instant now){
  if(a==null||patient==null)throw no("invalid_value");
  if(!a.permittedPatientIds().contains(patient))throw no("outside_care_scope");
  configured();
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_master_index WHERE patient_id=?")){bind(s,patient);try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");}}
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT t.attribute_id,t.attribute_kind,t.code,t.envelope_key_id,t.envelope,t.created_at,k.label_en,k.label_fr FROM patient_identity_attributes t "+
     "LEFT JOIN LATERAL (SELECT label_en,label_fr FROM patient_attribute_codes k WHERE k.code_kind=CASE t.attribute_kind WHEN 'IDENTIFIER' THEN 'IDENTIFIER_SYSTEM' WHEN 'CONTACT' THEN 'CONTACT_USE' END "+
     "AND k.code=t.code AND k.status IN ('ACTIVE','RETIRED') ORDER BY k.decided_at DESC NULLS LAST LIMIT 1) k ON true "+
     "WHERE t.patient_id=? AND t.status='ACTIVE' ORDER BY t.created_at,t.attribute_id LIMIT 200")){
    bind(s,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     UUID id=r.getObject(1,UUID.class);String keyId=r.getString(4);
     byte[] clear=LongitudinalEnvelopeCrypto.open(ctx(a,patient,id,keyId),new LongitudinalEnvelopeCrypto.Envelope(keyId,r.getBytes(5)),keys.envelope().resolve(keyId));
     Map<String,Object> m=new LinkedHashMap<>();m.put("attributeId",id.toString());m.put("kind",r.getString(2));m.put("code",r.getString(3));
     m.put("labelEn",r.getString(7));m.put("labelFr",r.getString(8));m.put("fields",PatientRegistryHttpHandler.parse(clear));m.put("createdAt",r.getTimestamp(6).toInstant().toString());out.add(m);
    }}
   }
   event(c,a,null,patient,null,"READ",null,null,now);
   return out;
  });
 }

 public List<Map<String,Object>> codes(TrustedAccessContext a){
  if(a==null||Set.of(READ,WRITE,CODE_PROPOSE,CODE_DECIDE).stream().noneMatch(a.capabilities()::contains))throw no("permission_denied");
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT code_id,code_kind,code,label_en,label_fr,issuer_required,status FROM patient_attribute_codes WHERE status IN ('PROPOSED','ACTIVE') ORDER BY code_kind,code LIMIT 500")){
    bind(s);try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("codeId",r.getString(1));m.put("codeKind",r.getString(2));m.put("code",r.getString(3));m.put("labelEn",r.getString(4));m.put("labelFr",r.getString(5));m.put("issuerRequired",r.getBoolean(6));m.put("status",r.getString(7));out.add(m);}}
   }
   return out;
  });
 }
 public CodeResult propose(TrustedAccessContext a,UUID command,String kind,String code,String labelEn,String labelFr,boolean issuerRequired,String reasonCode,Instant now){
  need(a,CODE_PROPOSE);String why=reason(reasonCode);
  if(command==null||!Set.of("IDENTIFIER_SYSTEM","CONTACT_USE").contains(String.valueOf(kind)))throw no("invalid_value");
  codeOf(code);String en=clean(labelEn,120,true),fr=clean(labelFr,120,true);
  if(issuerRequired&&!"IDENTIFIER_SYSTEM".equals(kind))throw no("invalid_value");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT code_id,status,code_kind,code FROM patient_attribute_codes WHERE propose_command=?")){bind(s,command);try(ResultSet r=s.executeQuery()){if(r.next()){if(!kind.equals(r.getString(3))||!code.equals(r.getString(4)))throw no("command_id_reused");return new CodeResult(r.getObject(1,UUID.class),r.getString(2),true);}}}
   try{UUID id=UUID.randomUUID();
    exec(c,"INSERT INTO patient_attribute_codes(tenant_id,facility_id,code_id,code_kind,code,label_en,label_fr,issuer_required,status,proposed_by,proposed_at,propose_reason,propose_command) VALUES(?,?,?,?,?,?,?,?,'PROPOSED',?,?,?,?)",a.tenantId(),a.facilityId(),id,kind,code,en,fr,issuerRequired,a.actorId(),now,why,command);
    return new CodeResult(id,"PROPOSED",false);
   }catch(SQLException e){if("23505".equals(e.getSQLState()))throw no("conflict");throw e;}
  });
 }
 public CodeResult decide(TrustedAccessContext a,UUID command,UUID codeId,boolean approve,String reasonCode,Instant now){
  need(a,CODE_DECIDE);String why=reason(reasonCode);if(command==null||codeId==null)throw no("invalid_value");
  return tx(c->{
   String status;UUID proposer,earlier;
   try(PreparedStatement s=c.prepareStatement("SELECT status,proposed_by,decide_command FROM patient_attribute_codes WHERE code_id=? FOR UPDATE")){bind(s,codeId);try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");status=r.getString(1);proposer=r.getObject(2,UUID.class);earlier=r.getObject(3,UUID.class);}}
   if(command.equals(earlier))return new CodeResult(codeId,status,true);
   if(!"PROPOSED".equals(status))throw no("already_decided");
   if(a.actorId().equals(proposer))throw no("maker_checker_same_person");
   String next=approve?"ACTIVE":"REJECTED";
   exec(c,"UPDATE patient_attribute_codes SET status=?,decided_by=?,decided_at=?,decision_reason=?,decide_command=? WHERE code_id=? AND status='PROPOSED'",next,a.actorId(),now,why,command,codeId);
   return new CodeResult(codeId,next,false);
  });
 }
 public CodeResult retireCode(TrustedAccessContext a,UUID command,UUID codeId,String reasonCode,Instant now){
  need(a,CODE_DECIDE);String why=reason(reasonCode);if(command==null||codeId==null)throw no("invalid_value");
  return tx(c->{
   String status;UUID decider,earlier;
   try(PreparedStatement s=c.prepareStatement("SELECT status,decided_by,retire_command FROM patient_attribute_codes WHERE code_id=? FOR UPDATE")){bind(s,codeId);try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");status=r.getString(1);decider=r.getObject(2,UUID.class);earlier=r.getObject(3,UUID.class);}}
   if(command.equals(earlier))return new CodeResult(codeId,status,true);
   if(!"ACTIVE".equals(status))throw no("conflict");
   if(a.actorId().equals(decider))throw no("maker_checker_same_person");
   exec(c,"UPDATE patient_attribute_codes SET status='RETIRED',retired_by=?,retired_at=?,retire_reason=?,retire_command=? WHERE code_id=? AND status='ACTIVE'",a.actorId(),now,why,command,codeId);
   return new CodeResult(codeId,"RETIRED",false);
  });
 }

 /** Exact keyed name and birth-date match, bounded. The search text is never stored; the audit keeps actor, time, outcome and the returned patient ids. */
 public List<Map<String,Object>> search(TrustedAccessContext a,String legalName,LocalDate dob,Instant now){
  if(a==null)throw no("permission_denied");
  boolean cap=a.capabilities().contains(SEARCH),ready=PatientAttributeKeys.usable(keys)&&searchesPerMinute>0;
  byte[] token=cap&&ready&&legalName!=null&&legalName.length()<=200?new PatientLookupIndexer(()->null,keys.hmacKey()).token(legalName,dob):null;
  String[] refusal={null};
  List<Map<String,Object>> out=tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){bind(s,a.tenantId()+"|"+a.facilityId()+"|"+a.actorId());s.execute();}
   if(!cap){audit(c,a,"DENIED",List.of(),now);refusal[0]="permission_denied";return List.of();}
   if(!ready){audit(c,a,"NOT_CONFIGURED",List.of(),now);refusal[0]="search_not_configured";return List.of();}
   if(token==null){audit(c,a,"INVALID",List.of(),now);refusal[0]="invalid_lookup";return List.of();}
   long recent;
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM patient_search_audit WHERE actor_id=? AND outcome='EXECUTED' AND searched_at>?")){bind(s,a.actorId(),now.minusSeconds(60));try(ResultSet r=s.executeQuery()){r.next();recent=r.getLong(1);}}
   if(recent>=searchesPerMinute){audit(c,a,"RATE_LIMITED",List.of(),now);refusal[0]="rate_limited";return List.of();}
   List<Map<String,Object>> items=new ArrayList<>();List<UUID> ids=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT m.patient_id,m.identity_status,m.revision FROM patient_identity_lookup l JOIN patient_master_index m ON m.tenant_id=l.tenant_id AND m.patient_id=l.patient_id WHERE l.lookup_hmac=? AND l.candidate_revision=m.revision AND m.identity_status<>'MERGED' ORDER BY m.patient_id LIMIT "+MAX_SEARCH_RESULTS)){
    s.setQueryTimeout(5);s.setBytes(1,token);try(ResultSet r=s.executeQuery()){while(r.next()){UUID p=r.getObject(1,UUID.class);ids.add(p);Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",p.toString());m.put("identityStatus",r.getString(2));m.put("revision",r.getLong(3));m.put("basis","EXACT_KEYED_NAME_AND_BIRTH_DATE");items.add(m);}}
   }
   audit(c,a,"EXECUTED",ids,now);
   return items;
  });
  if(refusal[0]!=null)throw no(refusal[0]);
  return out;
 }
 /** Shared gate of every search mode: capability, configuration, per-actor rate limit and the append-only audit with the returned ids. */
 private interface SearchBody{List<Map<String,Object>> run(Connection c,List<UUID> ids)throws SQLException;}
 private List<Map<String,Object>> searched(TrustedAccessContext a,Instant now,SearchBody body){
  if(a==null)throw no("permission_denied");
  boolean cap=a.capabilities().contains(SEARCH),ready=PatientAttributeKeys.usable(keys)&&searchesPerMinute>0;
  String[] refusal={null};List<UUID> ids=new ArrayList<>();
  List<Map<String,Object>> out=tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){bind(s,a.tenantId()+"|"+a.facilityId()+"|"+a.actorId());s.execute();}
   if(!cap){audit(c,a,"DENIED",List.of(),now);refusal[0]="permission_denied";return List.of();}
   if(!ready){audit(c,a,"NOT_CONFIGURED",List.of(),now);refusal[0]="search_not_configured";return List.of();}
   long recent;
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM patient_search_audit WHERE actor_id=? AND outcome='EXECUTED' AND searched_at>?")){bind(s,a.actorId(),now.minusSeconds(60));try(ResultSet r=s.executeQuery()){r.next();recent=r.getLong(1);}}
   if(recent>=searchesPerMinute){audit(c,a,"RATE_LIMITED",List.of(),now);refusal[0]="rate_limited";return List.of();}
   List<Map<String,Object>> items=body.run(c,ids);
   audit(c,a,"EXECUTED",ids,now);
   return items;
  });
  if(refusal[0]!=null)throw no(refusal[0]);
  return out;
 }
 private static String digitsOf(String v){
  if(v==null)return "";
  StringBuilder b=new StringBuilder();
  for(int i=0;i<v.length();i++){char ch=v.charAt(i);if(Character.isDigit(ch))b.append(ch);}
  return b.toString();
 }
 /**
  * Search by a phone number held as a CONTACT attribute (the reception Patients page and M01-S01
  * already send {phone}). Contact values are sealed, so there is no keyed index to reuse: this reads
  * the facility's active contact attributes (bounded, newest first), decrypts each one inside the
  * caller's scope and compares digit sequences (exact, or a 9+ digit suffix either way, so a local
  * number matches its +country form). Same capability, rate limit and audit as name search; the
  * searched number itself is never stored.
  */
 public List<Map<String,Object>> searchByPhone(TrustedAccessContext a,String phone,Instant now){
  String digits=digitsOf(phone);
  if(digits.length()<6||digits.length()>20)throw no("invalid_lookup");
  return searched(a,now,(c,ids)->{
   List<Map<String,Object>> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT t.patient_id,t.attribute_id,t.envelope_key_id,t.envelope,m.identity_status,m.revision "+
    "FROM patient_identity_attributes t JOIN patient_master_index m ON m.tenant_id=t.tenant_id AND m.patient_id=t.patient_id "+
    "WHERE t.tenant_id=? AND t.facility_id=? AND t.status='ACTIVE' AND t.attribute_kind='CONTACT' AND m.identity_status<>'MERGED' "+
    "ORDER BY t.created_at DESC,t.attribute_id LIMIT 20000")){
    bind(s,a.tenantId(),a.facilityId());
    try(ResultSet r=s.executeQuery()){while(r.next()&&items.size()<MAX_SEARCH_RESULTS){
     UUID patient=r.getObject(1,UUID.class);if(ids.contains(patient))continue;
     UUID id=r.getObject(2,UUID.class);String keyId=r.getString(3);
     String stored;
     try{byte[] clear=LongitudinalEnvelopeCrypto.open(ctx(a,patient,id,keyId),new LongitudinalEnvelopeCrypto.Envelope(keyId,r.getBytes(4)),keys.envelope().resolve(keyId));
      Object v=PatientRegistryHttpHandler.parse(clear).get("value");stored=digitsOf(v instanceof String str?str:null);}catch(RuntimeException undecryptable){continue;}
     boolean suffix=digits.length()>=9&&stored.endsWith(digits)||stored.length()>=9&&digits.endsWith(stored);
     if(stored.isEmpty()||!(stored.equals(digits)||suffix))continue;
     ids.add(patient);Map<String,Object> m=new LinkedHashMap<>();
     m.put("patientId",patient.toString());m.put("identityStatus",r.getString(5));m.put("revision",r.getLong(6));m.put("basis","PHONE_ATTRIBUTE");items.add(m);
    }}
   }
   return items;
  });
 }
 /**
  * Phone shown on the reception Patients list: for each given patient, the value of the newest ACTIVE
  * CONTACT attribute in the caller's facility (RLS also limits rows to tenant and facility). Needs READ.
  * Bounded to 100 patients (one list page). Patients without a contact, or whose value cannot be opened,
  * have no entry. Without usable keys the map is empty, so the list still renders with phone null.
  * This is a display read, not a search: nothing is written and no search rate limit applies.
  */
 public Map<UUID,String> primaryPhones(TrustedAccessContext a,Collection<UUID> patients,Instant now){
  need(a,READ);
  Map<UUID,String> out=new LinkedHashMap<>();
  if(patients==null||patients.isEmpty()||!PatientAttributeKeys.usable(keys))return out;
  if(patients.size()>100)throw no("invalid_limit");
  return tx(c->{
   // DISTINCT ON keeps the newest active contact per patient; the patient index V031 covers the lookup.
   try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT ON (t.patient_id) t.patient_id,t.attribute_id,t.envelope_key_id,t.envelope "+
    "FROM patient_identity_attributes t WHERE t.tenant_id=? AND t.facility_id=? AND t.status='ACTIVE' AND t.attribute_kind='CONTACT' AND t.patient_id=ANY(?) "+
    "ORDER BY t.patient_id,t.created_at DESC,t.attribute_id DESC")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
    s.setArray(3,c.createArrayOf("uuid",patients.toArray()));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     UUID patient=r.getObject(1,UUID.class);UUID id=r.getObject(2,UUID.class);String keyId=r.getString(3);
     try{byte[] clear=LongitudinalEnvelopeCrypto.open(ctx(a,patient,id,keyId),new LongitudinalEnvelopeCrypto.Envelope(keyId,r.getBytes(4)),keys.envelope().resolve(keyId));
      Object v=PatientRegistryHttpHandler.parse(clear).get("value");if(v instanceof String str&&!str.isBlank())out.put(patient,str);}
     catch(RuntimeException undecryptable){/* a value that cannot be opened is shown as no phone */}
    }}
   }
   return out;
  });
 }
 /**
  * Search by the short record reference printed at reception (the first block of the patient
  * reference, upper case on paper). The prefix is matched against the reference inside the actor's
  * tenant and home facility; at most MAX_SEARCH_RESULTS rows, audited like every other search.
  */
 public List<Map<String,Object>> searchByRecordPrefix(TrustedAccessContext a,String prefix,Instant now){
  if(prefix==null||!prefix.matches("[0-9a-fA-F]{8}"))throw no("invalid_lookup");
  String like=prefix.toLowerCase(Locale.ROOT)+"%";
  return searched(a,now,(c,ids)->{
   List<Map<String,Object>> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT patient_id,identity_status,revision FROM patient_master_index "+
    "WHERE tenant_id=? AND home_facility_id=? AND patient_id::text LIKE ? AND identity_status<>'MERGED' ORDER BY patient_id LIMIT "+MAX_SEARCH_RESULTS)){
    bind(s,a.tenantId(),a.facilityId(),like);
    try(ResultSet r=s.executeQuery()){while(r.next()){UUID p=r.getObject(1,UUID.class);ids.add(p);Map<String,Object> m=new LinkedHashMap<>();
     m.put("patientId",p.toString());m.put("identityStatus",r.getString(2));m.put("revision",r.getLong(3));m.put("basis","RECORD_REFERENCE_PREFIX");items.add(m);}}
   }
   return items;
  });
 }
 private static void audit(Connection c,TrustedAccessContext a,String outcome,List<UUID> ids,Instant now)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("INSERT INTO patient_search_audit(tenant_id,facility_id,audit_id,actor_id,searched_at,outcome,result_patient_ids) VALUES(?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,UUID.randomUUID());s.setObject(4,a.actorId());s.setTimestamp(5,Timestamp.from(now));s.setString(6,outcome);
   s.setArray(7,c.createArrayOf("uuid",ids.toArray()));s.executeUpdate();
  }
 }
}
