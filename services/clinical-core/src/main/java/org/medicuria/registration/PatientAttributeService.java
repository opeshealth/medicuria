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
 * The hospital patient number (SPH-0000123) is issued by the database with the registration (V1380; owner decision, 23 December 2026), not here: this class
 * only finds a patient by it. The identifiers kept here are the ones a person presents. The national Health ID comes only from OHN and is never made here.
 */
public final class PatientAttributeService {
 public static final String READ="patient:attribute-read",WRITE="patient:attribute-write",SEARCH="patient:search",CODE_PROPOSE="patient:attribute-code-propose",CODE_DECIDE="patient:attribute-code-decide";
 public static final int MAX_SEARCH_RESULTS=20;
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9._:-]{1,120}$"),REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private static final List<String> ADDRESS_FIELDS=List.of("line1","line2","locality","region","postalCode","country");
 /** The patient's own contact, not the next of kin's or guardian's, by the words of the governed code (the reception desk uses the same words). */
 private static final String OWN_CONTACT="t.code !~* '(kin|proche|next|emergency|urgence|guardian|tuteur)'";
 /** A name reduced to lower-case words without accents, computed by the database for both sides of the comparison. */
 private static String nameKey(String expression){
  return "btrim(regexp_replace(lower(regexp_replace(normalize("+expression+",NFKD),'[\\u0300-\\u036f]','','g')),'[^[:alnum:]]+',' ','g'))";
 }
 /**
  * Setting m01.registration.defaultAttributeCodes: the standard list, in the order of the registration form. It is usable from installation
  * (owner, 20 December 2026), so reception never waits for an administrator to register a passport. A hospital removes a standard code with two
  * people: one proposes it on the governed codes screen and a different person rejects it (or retires an approved one). It stays usable until then.
  * A code of the hospital's own still needs one person to propose it and another to approve it.
  */
 static final String OLD_FILE="OLD_FILE_NUMBER";
 private record DefaultCode(String kind,String code,String labelEn,String labelFr){}
 private static final List<DefaultCode> INSTALL_DEFAULT_CODES=List.of(
  new DefaultCode("IDENTIFIER_SYSTEM","NATIONAL_ID","National ID card","Carte nationale d’identité"),
  new DefaultCode("IDENTIFIER_SYSTEM","PASSPORT","Passport","Passeport"),
  new DefaultCode("IDENTIFIER_SYSTEM","BIRTH_CERTIFICATE","Birth certificate","Acte de naissance"),
  new DefaultCode("IDENTIFIER_SYSTEM","DRIVING_LICENCE","Driving licence","Permis de conduire"),
  new DefaultCode("IDENTIFIER_SYSTEM","RESIDENCE_PERMIT","Residence permit","Titre de séjour"),
  new DefaultCode("IDENTIFIER_SYSTEM","INSURANCE_CARD","Insurance card","Carte d’assurance"),
  // The number on the hospital's earlier paper file, so an old patient is found from the card they bring.
  new DefaultCode("IDENTIFIER_SYSTEM",OLD_FILE,"Old paper file number","Ancien numéro de dossier papier"),
  new DefaultCode("CONTACT_USE","PHONE","Phone","Téléphone"),
  new DefaultCode("CONTACT_USE","NEXT_OF_KIN_PHONE","Next of kin phone","Téléphone du proche"));
 public record Added(UUID attributeId,boolean replayed){}
 public record CodeResult(UUID codeId,String status,boolean replayed){}
 private final RegistrationJdbc.Connections connections;private final PatientAttributeKeys keys;private final Integer fixedLimit;
 /** The limit of searches per person and minute is the hospital's setting m01.registration.patientSearchesPerMinute, read at each search. */
 public PatientAttributeService(RegistrationJdbc.Connections connections,PatientAttributeKeys keys){this(connections,keys,null);}
 /** For tests of this package: a fixed limit instead of the setting; zero refuses every search. */
 PatientAttributeService(RegistrationJdbc.Connections connections,PatientAttributeKeys keys,Integer fixedLimit){
  this.connections=Objects.requireNonNull(connections);this.keys=keys==null?PatientAttributeKeys.UNCONFIGURED:keys;this.fixedLimit=fixedLimit;
 }
 private static PatientIdentityJdbc.Refused no(String c){return new PatientIdentityJdbc.Refused(c);}
 private interface Work<T>{T run(Connection c)throws SQLException;}
 /** One transaction. Any refusal or failure rolls back, and a database error becomes a stable code, never its text. */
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
   bind(s,kind,code);try(ResultSet r=s.executeQuery()){if(r.next()){issuer[0]=r.getBoolean(1);return true;}}
  }
  issuer[0]=false;
  return standard(kind,code)!=null&&!refusedCodes(c).contains(kind+"|"+code);
 }
 /** The standard code of this kind, or null when it is the hospital's own. */
 private static DefaultCode standard(String kind,String code){
  for(DefaultCode d:INSTALL_DEFAULT_CODES)if(d.kind().equals(kind)&&d.code().equals(code))return d;
  return null;
 }
 /** The codes this hospital rejected or retired, as kind|code: a standard code among them is no longer usable unless it is approved again. */
 private static Set<String> refusedCodes(Connection c)throws SQLException{
  Set<String> out=new HashSet<>();
  try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT code_kind,code FROM patient_attribute_codes WHERE status IN ('REJECTED','RETIRED')")){
   s.setQueryTimeout(5);try(ResultSet r=s.executeQuery()){while(r.next())out.add(r.getString(1)+"|"+r.getString(2));}
  }
  return out;
 }
 /** The hospital's own label, else the standard one (a standard code in use since installation has no row of its own). */
 private static String label(String stored,String kind,String code,boolean french){
  if(stored!=null||kind==null||code==null)return stored;
  DefaultCode d=standard(kind,code);return d==null?null:french?d.labelFr():d.labelEn();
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
   // V1360: the record of the patient's mother or father in this hospital. An administrative link only; it gives no right over the patient.
   case "PARENT"->{if(codeIn!=null)throw no("invalid_value");String v=clean(fieldsIn.get("value"),36,true);UUID parent;
    try{parent=UUID.fromString(v);}catch(IllegalArgumentException e){throw no("invalid_value");}
    if(parent.equals(patient)||!parent.toString().equals(v.toLowerCase(Locale.ROOT)))throw no("invalid_value");payload.put("value",parent.toString());}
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
   if(kind.equals("PARENT"))parentAllowed(c,patient,UUID.fromString(payload.get("value")));
   return new Added(insert(c,a,command,patient,kind,c0,payload,json,fp,now),false);
  });
 }
 /**
  * The identity document given at the registration desk, kept on the patient that the caller's transaction has just created. It needs only the right to
  * register: whoever registers a patient asks for the document, and nothing already recorded can be read or changed this way. Does not commit.
  */
 void addAtRegistration(Connection c,TrustedAccessContext a,UUID command,UUID patient,RegistrationIdentityDocument document,Instant now)throws SQLException{
  need(a,"patient:register");configured();
  String code=codeOf(document.type());Map<String,String> payload=new LinkedHashMap<>();
  payload.put("value",clean(document.number(),120,true));
  String issuer=clean(document.issuer(),120,false);if(issuer!=null)payload.put("issuer",issuer);
  String json=canonical(payload);
  insert(c,a,command,patient,"IDENTIFIER",code,payload,json,hmac("m01-attr-command-v1|"+a.tenantId()+"|"+a.facilityId()+"|"+patient+"|IDENTIFIER|"+code+"|"+json),now);
 }
 /** The parent's record exists here and is live, is not already linked, and is not itself the child of this patient. */
 private static void parentAllowed(Connection c,UUID patient,UUID parent)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT identity_status FROM patient_master_index WHERE patient_id=?")){
   bind(s,parent);try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");if("MERGED".equals(r.getString(1)))throw no("patient_merged");}
  }
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_identity_attributes WHERE attribute_kind='PARENT' AND status='ACTIVE' AND (patient_id=? AND related_patient_id=? OR patient_id=? AND related_patient_id=?) LIMIT 1")){
   bind(s,patient,parent,parent,patient);try(ResultSet r=s.executeQuery()){if(r.next())throw no("conflict");}
  }
 }
 /**
  * The family records of a patient in this hospital: PARENT (with the link to retire when it is wrong), CHILD, and SIBLING (another child of the same
  * parent). Record ids only; whoever may not read a record sees no name for it.
  */
 public List<Map<String,Object>> family(TrustedAccessContext a,UUID patient,Instant now){
  need(a,READ);if(patient==null)throw no("invalid_value");
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT 'PARENT',l.related_patient_id,l.attribute_id FROM patient_identity_attributes l WHERE l.patient_id=? AND l.attribute_kind='PARENT' AND l.status='ACTIVE' "+
     "UNION ALL SELECT 'CHILD',l.patient_id,l.attribute_id FROM patient_identity_attributes l WHERE l.related_patient_id=? AND l.attribute_kind='PARENT' AND l.status='ACTIVE' "+
     "UNION ALL SELECT DISTINCT 'SIBLING',o.patient_id,NULL::uuid FROM patient_identity_attributes l JOIN patient_identity_attributes o ON o.tenant_id=l.tenant_id AND o.facility_id=l.facility_id "+
     "AND o.related_patient_id=l.related_patient_id AND o.patient_id<>l.patient_id AND o.attribute_kind='PARENT' AND o.status='ACTIVE' WHERE l.patient_id=? AND l.attribute_kind='PARENT' AND l.status='ACTIVE' LIMIT 100")){
    s.setQueryTimeout(5);bind(s,patient,patient,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("relation",r.getString(1));m.put("patientId",r.getObject(2,UUID.class).toString());m.put("attributeId",r.getObject(3)==null?null:r.getObject(3).toString());out.add(m);
    }}
   }
   event(c,a,null,patient,null,"READ",null,null,now);
   return out;
  });
 }
 /**
  * Keyed search tokens (V1696), so a number is found among any count of patients without opening them all. A phone is keyed by its last nine digits:
  * the same number with and without the country code share the token, and the whole number is compared afterwards. Null when there is too little to key.
  */
 private byte[] phoneToken(TrustedAccessContext a,String digits){
  return digits.length()<6?null:searchToken(a,"CONTACT",digits.length()>9?digits.substring(digits.length()-9):digits);
 }
 private byte[] fileToken(TrustedAccessContext a,String key){return key.length()<2?null:searchToken(a,OLD_FILE,key);}
 private byte[] searchToken(TrustedAccessContext a,String kind,String key){return hmac("m01-search-token-v1|"+a.tenantId()+"|"+a.facilityId()+"|"+kind+"|"+key);}
 /** Seals and writes one attribute with its event and outbox row, in the caller's transaction. */
 private UUID insert(Connection c,TrustedAccessContext a,UUID command,UUID patient,String kind,String c0,Map<String,String> payload,String json,byte[] fp,Instant now)throws SQLException{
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
   try(PreparedStatement s=c.prepareStatement("INSERT INTO patient_identity_attributes(tenant_id,facility_id,attribute_id,patient_id,attribute_kind,code,identifier_token,envelope_key_id,envelope,status,created_by,created_at,related_patient_id,search_token) VALUES(?,?,?,?,?,?,?,?,?,'ACTIVE',?,?,?,?)")){
    s.setBytes(13,kind.equals("CONTACT")?phoneToken(a,digitsOf(payload.get("value"))):OLD_FILE.equals(c0)?fileToken(a,fileKey(payload.get("value"))):null);
    s.setObject(12,kind.equals("PARENT")?UUID.fromString(payload.get("value")):null,java.sql.Types.OTHER);
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,id);s.setObject(4,patient);s.setString(5,kind);s.setString(6,c0);s.setBytes(7,token);s.setString(8,env.keyId());s.setBytes(9,env.value());s.setObject(10,a.actorId());s.setTimestamp(11,Timestamp.from(now));s.executeUpdate();
   }
   event(c,a,command,patient,id,"ADDED",null,fp,now);outbox(c,a,id,1,"patient.attribute.added",command);
   return id;
 }

 /**
  * Retires one attribute with a reason; the sealed row is kept. Needs the attribute write permission.
  * Writes the event and the outbox row; the same command id answers "replay".
  */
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
     m.put("attributeId",id.toString());m.put("type",r.getString(2));m.put("typeLabelEn",label(r.getString(7),"IDENTIFIER_SYSTEM",r.getString(2),false));m.put("typeLabelFr",label(r.getString(8),"IDENTIFIER_SYSTEM",r.getString(2),true));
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
   try(PreparedStatement s=c.prepareStatement("SELECT attribute_id,attribute_kind,code,envelope_key_id,envelope,created_at FROM patient_identity_attributes WHERE patient_id=? AND status='ACTIVE' AND attribute_kind<>'PARENT' ORDER BY created_at,attribute_id LIMIT 200")){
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
     "WHERE t.patient_id=? AND t.status='ACTIVE' AND t.attribute_kind<>'PARENT' ORDER BY t.created_at,t.attribute_id LIMIT 200")){
    bind(s,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     UUID id=r.getObject(1,UUID.class);String keyId=r.getString(4);
     byte[] clear=LongitudinalEnvelopeCrypto.open(ctx(a,patient,id,keyId),new LongitudinalEnvelopeCrypto.Envelope(keyId,r.getBytes(5)),keys.envelope().resolve(keyId));
     Map<String,Object> m=new LinkedHashMap<>();m.put("attributeId",id.toString());m.put("kind",r.getString(2));m.put("code",r.getString(3));
     String codeKind="IDENTIFIER".equals(r.getString(2))?"IDENTIFIER_SYSTEM":"CONTACT".equals(r.getString(2))?"CONTACT_USE":null;
     m.put("labelEn",label(r.getString(7),codeKind,r.getString(3),false));m.put("labelFr",label(r.getString(8),codeKind,r.getString(3),true));m.put("fields",PatientRegistryHttpHandler.parse(clear));m.put("createdAt",r.getTimestamp(6).toInstant().toString());out.add(m);
    }}
   }
   event(c,a,null,patient,null,"READ",null,null,now);
   return out;
  });
 }

 /** The codes a form may offer: the hospital's own rows, plus the standard ones it has neither replaced nor refused. */
 public List<Map<String,Object>> codes(TrustedAccessContext a){
  if(a==null||Set.of(READ,WRITE,CODE_PROPOSE,CODE_DECIDE).stream().noneMatch(a.capabilities()::contains))throw no("permission_denied");
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT code_id,code_kind,code,label_en,label_fr,issuer_required,status FROM patient_attribute_codes WHERE status IN ('PROPOSED','ACTIVE') ORDER BY code_kind,array_position(?,code) NULLS LAST,code LIMIT 500")){
    // The usual documents first, as the registration form lists them, then the hospital's own codes.
    s.setQueryTimeout(5);s.setArray(1,c.createArrayOf("text",INSTALL_DEFAULT_CODES.stream().map(DefaultCode::code).toArray()));try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("codeId",r.getString(1));m.put("codeKind",r.getString(2));m.put("code",r.getString(3));m.put("labelEn",r.getString(4));m.put("labelFr",r.getString(5));m.put("issuerRequired",r.getBoolean(6));m.put("status",r.getString(7));out.add(m);}}
   }
   // The standard codes without an approved row of their own. "installed" tells the screen there is no row to retire.
   Set<String> refused=refusedCodes(c);int at=0;
   for(DefaultCode d:INSTALL_DEFAULT_CODES){
    if(refused.contains(d.kind()+"|"+d.code())||out.stream().anyMatch(m->"ACTIVE".equals(m.get("status"))&&d.kind().equals(m.get("codeKind"))&&d.code().equals(m.get("code"))))continue;
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("codeId",UUID.nameUUIDFromBytes(("m01-standard|"+d.kind()+"|"+d.code()).getBytes(StandardCharsets.UTF_8)).toString());m.put("codeKind",d.kind());m.put("code",d.code());
    m.put("labelEn",d.labelEn());m.put("labelFr",d.labelFr());m.put("issuerRequired",false);m.put("status","ACTIVE");m.put("installed",true);
    out.add(at++,m);
   }
   return out;
  });
 }
 /** Audit row of a change of the hospital's code list, in its transaction, with the reason code. The command id leads to the code. */
 private static void codeAudit(Connection c,TrustedAccessContext a,String step,UUID command,String why)throws SQLException{
  org.medicuria.safety.SafetyAudit.record(c,a,null,"M01","settings.attribute_code_"+step,command,"STAFF-JOB-RIGHT","OK",why.toLowerCase(Locale.ROOT));
 }
 /** Proposes an identifier system or a contact use. It cannot be used before somebody else approves it. */
 public CodeResult propose(TrustedAccessContext a,UUID command,String kind,String code,String labelEn,String labelFr,boolean issuerRequired,String reasonCode,Instant now){
  need(a,CODE_PROPOSE);String why=reason(reasonCode);
  if(command==null||!Set.of("IDENTIFIER_SYSTEM","CONTACT_USE").contains(String.valueOf(kind)))throw no("invalid_value");
  codeOf(code);String en=clean(labelEn,120,true),fr=clean(labelFr,120,true);
  if(issuerRequired&&!"IDENTIFIER_SYSTEM".equals(kind))throw no("invalid_value");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT code_id,status,code_kind,code FROM patient_attribute_codes WHERE propose_command=?")){bind(s,command);try(ResultSet r=s.executeQuery()){if(r.next()){if(!kind.equals(r.getString(3))||!code.equals(r.getString(4)))throw no("command_id_reused");return new CodeResult(r.getObject(1,UUID.class),r.getString(2),true);}}}
   try{UUID id=UUID.randomUUID();
    exec(c,"INSERT INTO patient_attribute_codes(tenant_id,facility_id,code_id,code_kind,code,label_en,label_fr,issuer_required,status,proposed_by,proposed_at,propose_reason,propose_command) VALUES(?,?,?,?,?,?,?,?,'PROPOSED',?,?,?,?)",a.tenantId(),a.facilityId(),id,kind,code,en,fr,issuerRequired,a.actorId(),now,why,command);
    codeAudit(c,a,"proposed",command,why);
    return new CodeResult(id,"PROPOSED",false);
   }catch(SQLException e){if("23505".equals(e.getSQLState()))throw no("conflict");throw e;}
  });
 }
 /**
  * Proposes the installation default codes this hospital has never had. Each becomes an ordinary PROPOSED row (who, when, why) that a DIFFERENT
  * person must approve with {@link #decide}; nothing becomes active here. A code the hospital already proposed, approved, refused or retired is left
  * alone, so pressing twice, or a retry after a lost reply, proposes nothing twice. Returns the codes that wait because of this command.
  */
 public List<Map<String,Object>> proposeDefaults(TrustedAccessContext a,UUID command,String reasonCode,Instant now){
  need(a,CODE_PROPOSE);String why=reason(reasonCode);if(command==null)throw no("invalid_value");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){bind(s,"m01-default-codes|"+a.tenantId()+"|"+a.facilityId());s.execute();}
   List<Map<String,Object>> out=new ArrayList<>();
   for(DefaultCode d:INSTALL_DEFAULT_CODES){
    // One command per code, derived from the caller's: the unique propose_command then recognises the retry.
    UUID own=UUID.nameUUIDFromBytes((command+"|"+d.kind()+"|"+d.code()).getBytes(StandardCharsets.UTF_8));UUID id=null;boolean known=false;
    try(PreparedStatement s=c.prepareStatement("SELECT code_id,propose_command,status FROM patient_attribute_codes WHERE code_kind=? AND code=?")){
     bind(s,d.kind(),d.code());
     try(ResultSet r=s.executeQuery()){while(r.next()){known=true;if(own.equals(r.getObject(2,UUID.class))&&"PROPOSED".equals(r.getString(3)))id=r.getObject(1,UUID.class);}}
    }
    if(!known){
     id=UUID.randomUUID();
     exec(c,"INSERT INTO patient_attribute_codes(tenant_id,facility_id,code_id,code_kind,code,label_en,label_fr,issuer_required,status,proposed_by,proposed_at,propose_reason,propose_command) VALUES(?,?,?,?,?,?,?,false,'PROPOSED',?,?,?,?)",
      a.tenantId(),a.facilityId(),id,d.kind(),d.code(),d.labelEn(),d.labelFr(),a.actorId(),now,why,own);
     codeAudit(c,a,"proposed",own,why);
    }
    if(id!=null){Map<String,Object> m=new LinkedHashMap<>();m.put("codeId",id.toString());m.put("codeKind",d.kind());m.put("code",d.code());out.add(m);}
   }
   return out;
  });
 }
 private record CodeRow(String status,UUID person,UUID command){}
 /**
  * The code, locked for a change. Row security (R031) hides a rejected or retired code from FOR UPDATE, so such a code is read without the lock, which it
  * no longer needs because it never changes again: a retry after a lost reply gets its answer instead of not_found.
  */
 private static CodeRow codeForChange(Connection c,UUID codeId,String person,String command)throws SQLException{
  for(String lock:List.of(" FOR UPDATE",""))
   try(PreparedStatement s=c.prepareStatement("SELECT status,"+person+","+command+" FROM patient_attribute_codes WHERE code_id=?"+lock)){
    bind(s,codeId);try(ResultSet r=s.executeQuery()){if(r.next())return new CodeRow(r.getString(1),r.getObject(2,UUID.class),r.getObject(3,UUID.class));}
   }
  throw no("not_found");
 }
 /** Approves or rejects a proposed code. The proposer may decide only where the rule registration.codes_second_person is off. */
 public CodeResult decide(TrustedAccessContext a,UUID command,UUID codeId,boolean approve,String reasonCode,Instant now){
  need(a,CODE_DECIDE);String why=reason(reasonCode);if(command==null||codeId==null)throw no("invalid_value");
  return tx(c->{
   CodeRow row=codeForChange(c,codeId,"proposed_by","decide_command");String status=row.status();UUID proposer=row.person(),earlier=row.command();
   if(command.equals(earlier))return new CodeResult(codeId,status,true);
   if(!"PROPOSED".equals(status))throw no("already_decided");
   if(a.actorId().equals(proposer)&&org.medicuria.workflowrules.WorkflowRules.on(c,a,org.medicuria.workflowrules.WorkflowRule.REGISTRATION_CODES_SECOND_PERSON))throw no("maker_checker_same_person");
   String next=approve?"ACTIVE":"REJECTED";
   exec(c,"UPDATE patient_attribute_codes SET status=?,decided_by=?,decided_at=?,decision_reason=?,decide_command=? WHERE code_id=? AND status='PROPOSED'",next,a.actorId(),now,why,command,codeId);
   codeAudit(c,a,approve?"approved":"rejected",command,why);
   return new CodeResult(codeId,next,false);
  });
 }
 /** Retires an active code. The person who approved it may retire it only where registration.codes_second_person is off. */
 public CodeResult retireCode(TrustedAccessContext a,UUID command,UUID codeId,String reasonCode,Instant now){
  need(a,CODE_DECIDE);String why=reason(reasonCode);if(command==null||codeId==null)throw no("invalid_value");
  return tx(c->{
   CodeRow row=codeForChange(c,codeId,"decided_by","retire_command");String status=row.status();UUID decider=row.person(),earlier=row.command();
   if(command.equals(earlier))return new CodeResult(codeId,status,true);
   if(!"ACTIVE".equals(status))throw no("conflict");
   if(a.actorId().equals(decider)&&org.medicuria.workflowrules.WorkflowRules.on(c,a,org.medicuria.workflowrules.WorkflowRule.REGISTRATION_CODES_SECOND_PERSON))throw no("maker_checker_same_person");
   exec(c,"UPDATE patient_attribute_codes SET status='RETIRED',retired_by=?,retired_at=?,retire_reason=?,retire_command=? WHERE code_id=? AND status='ACTIVE'",a.actorId(),now,why,command,codeId);
   codeAudit(c,a,"retired",command,why);
   return new CodeResult(codeId,"RETIRED",false);
  });
 }

 private long searchLimit(Connection c)throws SQLException{return fixedLimit!=null?fixedLimit:ReceptionSettings.current(c).patientSearchesPerMinute();}
 /** Exact keyed name and birth-date match, bounded. The search text is never stored; the audit keeps actor, time, outcome and the returned patient ids. */
 public List<Map<String,Object>> search(TrustedAccessContext a,String legalName,LocalDate dob,Instant now){
  if(a==null)throw no("permission_denied");
  boolean cap=a.capabilities().contains(SEARCH),ready=PatientAttributeKeys.usable(keys)&&(fixedLimit==null||fixedLimit>0);
  List<byte[]> token=cap&&ready&&legalName!=null&&legalName.length()<=200?new PatientLookupIndexer(()->null,keys.hmacKey()).searchTokens(legalName,dob):List.of();
  String[] refusal={null};
  List<Map<String,Object>> out=tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){bind(s,a.tenantId()+"|"+a.facilityId()+"|"+a.actorId());s.execute();}
   if(!cap){audit(c,a,"DENIED",List.of(),now);refusal[0]="permission_denied";return List.of();}
   if(!ready){audit(c,a,"NOT_CONFIGURED",List.of(),now);refusal[0]="search_not_configured";return List.of();}
   if(token.isEmpty()){audit(c,a,"INVALID",List.of(),now);refusal[0]="invalid_lookup";return List.of();}
   long recent;
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM patient_search_audit WHERE actor_id=? AND outcome='EXECUTED' AND searched_at>?")){bind(s,a.actorId(),now.minusSeconds(60));try(ResultSet r=s.executeQuery()){r.next();recent=r.getLong(1);}}
   if(recent>=searchLimit(c)){audit(c,a,"RATE_LIMITED",List.of(),now);refusal[0]="rate_limited";return List.of();}
   List<Map<String,Object>> items=new ArrayList<>();List<UUID> ids=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT m.patient_id,m.identity_status,m.revision FROM patient_identity_lookup l JOIN patient_master_index m ON m.tenant_id=l.tenant_id AND m.patient_id=l.patient_id WHERE l.lookup_hmac=ANY(?) AND l.candidate_revision=m.revision AND m.identity_status<>'MERGED' ORDER BY m.patient_id LIMIT "+MAX_SEARCH_RESULTS)){
    s.setQueryTimeout(5);s.setArray(1,c.createArrayOf("bytea",token.toArray(new byte[0][])));try(ResultSet r=s.executeQuery()){while(r.next()){UUID p=r.getObject(1,UUID.class);ids.add(p);Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",p.toString());m.put("identityStatus",r.getString(2));m.put("revision",r.getLong(3));m.put("basis","EXACT_KEYED_NAME_AND_BIRTH_DATE");items.add(m);}}
   }
   audit(c,a,"EXECUTED",ids,now);
   return items;
  });
  if(refusal[0]!=null)throw no(refusal[0]);
  return out;
 }
 /** Shared gate of every search mode: capability, configuration, per-actor rate limit and the append-only audit with the returned ids. */
 private interface SearchBody{List<Map<String,Object>> run(Connection c,List<UUID> ids)throws SQLException;}
 /**
  * The shared frame of every search: permission, readiness and rate limit, then the search, and always one audit row.
  * A refused search is audited too, so the refusal is raised only after the commit.
  */
 private List<Map<String,Object>> searched(TrustedAccessContext a,Instant now,SearchBody body){
  if(a==null)throw no("permission_denied");
  boolean cap=a.capabilities().contains(SEARCH),ready=PatientAttributeKeys.usable(keys)&&(fixedLimit==null||fixedLimit>0);
  String[] refusal={null};List<UUID> ids=new ArrayList<>();
  List<Map<String,Object>> out=tx(c->{
   // One search at a time per person, so parallel requests cannot pass the rate limit together.
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){bind(s,a.tenantId()+"|"+a.facilityId()+"|"+a.actorId());s.execute();}
   if(!cap){audit(c,a,"DENIED",List.of(),now);refusal[0]="permission_denied";return List.of();}
   if(!ready){audit(c,a,"NOT_CONFIGURED",List.of(),now);refusal[0]="search_not_configured";return List.of();}
   long recent;
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM patient_search_audit WHERE actor_id=? AND outcome='EXECUTED' AND searched_at>?")){bind(s,a.actorId(),now.minusSeconds(60));try(ResultSet r=s.executeQuery()){r.next();recent=r.getLong(1);}}
   if(recent>=searchLimit(c)){audit(c,a,"RATE_LIMITED",List.of(),now);refusal[0]="rate_limited";return List.of();}
   List<Map<String,Object>> items=body.run(c,ids);
   audit(c,a,"EXECUTED",ids,now);
   return PatientIdentityJdbc.numbered(c,items,"patientId","patientNumber");
  });
  if(refusal[0]!=null)throw no(refusal[0]);
  return out;
 }
 /**
  * Search by name alone, as the drawn Patients page and the drawn duplicate check need: every word typed must be in the name, in any order, whatever
  * the case or the accents. The same name (same words) comes first with basis SAME_NAME, the others follow as NAME_CONTAINS. Reads the recorded
  * demographics of the caller's facility, so it also finds patients without a date of birth, who are never in the keyed index. Same capability,
  * rate limit and audit as the other modes; the text typed is not stored.
  */
 public List<Map<String,Object>> searchByName(TrustedAccessContext a,String name,Instant now){
  if(name==null||name.length()>200||name.codePoints().filter(Character::isLetterOrDigit).count()<2||name.chars().anyMatch(Character::isISOControl))throw no("invalid_lookup");
  return searched(a,now,(c,ids)->{
   List<Map<String,Object>> items=new ArrayList<>();
   String words="(SELECT array_agg(w ORDER BY w) FROM unnest(string_to_array(%s,' ')) w)";
   // name_key is nameKey(legal_name), kept by the database beside the name (V1699). A word is letters and digits only, so it holds no wildcard. Names of the same words are equally long: only those are compared word by word.
   try(PreparedStatement s=c.prepareStatement("WITH w AS MATERIALIZED (SELECT "+nameKey("?::text")+" AS k), "+
    "q AS MATERIALIZED (SELECT w.k,ARRAY(SELECT '%'||x||'%' FROM unnest(string_to_array(w.k,' ')) x) AS parts FROM w), "+
    "n AS (SELECT d.tenant_id,d.patient_id,d.name_key AS k FROM patient_registration_demographics d WHERE d.tenant_id=? AND d.facility_id=? AND d.name_key IS NOT NULL) "+
    "SELECT m.patient_id,m.identity_status,m.revision,(length(n.k)=length(q.k) AND "+words.formatted("n.k")+"="+words.formatted("q.k")+") AS same_name FROM q CROSS JOIN n "+
    "JOIN patient_master_index m ON m.tenant_id=n.tenant_id AND m.patient_id=n.patient_id "+
    "WHERE m.identity_status<>'MERGED' AND q.k<>'' AND n.k LIKE ALL(q.parts) "+
    "ORDER BY same_name DESC,n.k,m.patient_id LIMIT "+MAX_SEARCH_RESULTS)){
    bind(s,name,a.tenantId(),a.facilityId());
    try(ResultSet r=s.executeQuery()){while(r.next())items.add(hit(r,ids,r.getBoolean(4)?"SAME_NAME":"NAME_CONTAINS"));}
   }
   return items;
  });
 }
 /** Search by date of birth alone: the facility's patients born that day, by name. Same capability, rate limit and audit as the other modes. */
 public List<Map<String,Object>> searchByBirthDate(TrustedAccessContext a,LocalDate dob,Instant now){
  if(dob==null)throw no("invalid_lookup");
  return searched(a,now,(c,ids)->{
   List<Map<String,Object>> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT m.patient_id,m.identity_status,m.revision FROM patient_registration_demographics d "+
    "JOIN patient_master_index m ON m.tenant_id=d.tenant_id AND m.patient_id=d.patient_id "+
    "WHERE d.tenant_id=? AND d.facility_id=? AND d.date_of_birth=? AND m.identity_status<>'MERGED' ORDER BY d.legal_name,m.patient_id LIMIT "+MAX_SEARCH_RESULTS)){
    bind(s,a.tenantId(),a.facilityId(),dob);
    try(ResultSet r=s.executeQuery()){while(r.next())items.add(hit(r,ids,"BIRTH_DATE"));}
   }
   return items;
  });
 }
 /** One search result (patient, state, revision in columns 1 to 3), noted for the audit. */
 private static Map<String,Object> hit(ResultSet r,List<UUID> ids,String basis)throws SQLException{
  UUID p=r.getObject(1,UUID.class);ids.add(p);
  Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",p.toString());m.put("identityStatus",r.getString(2));m.put("revision",r.getLong(3));m.put("basis",basis);return m;
 }
 private String contactValue(TrustedAccessContext a,UUID patient,UUID attribute,String keyId,byte[] envelope){
  try{Object v=PatientRegistryHttpHandler.parse(LongitudinalEnvelopeCrypto.open(ctx(a,patient,attribute,keyId),new LongitudinalEnvelopeCrypto.Envelope(keyId,envelope),keys.envelope().resolve(keyId))).get("value");
   return v instanceof String s&&!s.isBlank()?s:null;
  }catch(RuntimeException undecryptable){return null;}
 }
 /** One phone number the patient had: from when, and who recorded it. */
 public record PhoneRecord(String value,Instant recordedAt,UUID recordedBy){}
 /**
  * The patient's own phone numbers in the order they were recorded, replaced and retired ones included, for the change history. Needs READ; the
  * read is recorded in the append-only attribute events. A value that cannot be opened is left out.
  */
 public List<PhoneRecord> phoneHistory(TrustedAccessContext a,UUID patient,Instant now){
  need(a,READ);configured();if(patient==null)throw no("invalid_value");
  return tx(c->{
   List<PhoneRecord> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT t.attribute_id,t.envelope_key_id,t.envelope,t.created_at,t.created_by FROM patient_identity_attributes t "+
    "WHERE t.tenant_id=? AND t.facility_id=? AND t.patient_id=? AND t.attribute_kind='CONTACT' AND "+OWN_CONTACT+" ORDER BY t.created_at,t.attribute_id LIMIT 200")){
    bind(s,a.tenantId(),a.facilityId(),patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     String v=contactValue(a,patient,r.getObject(1,UUID.class),r.getString(2),r.getBytes(3));
     if(v!=null)out.add(new PhoneRecord(v,r.getTimestamp(4).toInstant(),r.getObject(5,UUID.class)));
    }}
   }
   event(c,a,null,patient,null,"READ",null,null,now);
   return out;
  });
 }
 /**
  * Other records of the facility with the same phone number as this patient (drawn "Possible duplicates"): ids and state only, never a number.
  * The numbers are sealed, so the active contacts are opened and compared here, like {@link #searchByPhone}. Needs READ; the read is recorded.
  */
 public List<Map<String,Object>> samePhone(TrustedAccessContext a,UUID patient,int limit,Instant now){
  need(a,READ);configured();if(patient==null)throw no("invalid_value");if(limit<1||limit>MAX_SEARCH_RESULTS)throw no("invalid_limit");
  return tx(c->{
   Set<String> own=new HashSet<>();Map<UUID,Map<String,Object>> found=new LinkedHashMap<>();
   record Other(UUID patient,String status,long revision,String digits){}
   List<Other> others=new ArrayList<>();
   String numbers="SELECT t.patient_id,t.attribute_id,t.envelope_key_id,t.envelope,m.identity_status,m.revision FROM patient_identity_attributes t "+
    "JOIN patient_master_index m ON m.tenant_id=t.tenant_id AND m.patient_id=t.patient_id "+
    "WHERE t.tenant_id=? AND t.facility_id=? AND t.status='ACTIVE' AND t.attribute_kind='CONTACT' AND "+OWN_CONTACT+" AND m.identity_status<>'MERGED' ";
   try(PreparedStatement s=c.prepareStatement(numbers+"AND t.patient_id=? LIMIT 200")){
    bind(s,a.tenantId(),a.facilityId(),patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){String d=digitsOf(contactValue(a,patient,r.getObject(2,UUID.class),r.getString(3),r.getBytes(4)));if(d.length()>=6)own.add(d);}}
   }
   // Without a number of their own there is nothing to compare. Rows from before V1696 have no token and are opened one by one.
   if(!own.isEmpty())try(PreparedStatement s=c.prepareStatement(numbers+"AND t.patient_id<>? AND (t.search_token=ANY(?) OR t.search_token IS NULL) ORDER BY t.created_at DESC,t.attribute_id LIMIT 20000")){
    bind(s,a.tenantId(),a.facilityId(),patient,c.createArrayOf("bytea",own.stream().map(d->phoneToken(a,d)).toArray(byte[][]::new)));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     UUID p=r.getObject(1,UUID.class);String digits=digitsOf(contactValue(a,p,r.getObject(2,UUID.class),r.getString(3),r.getBytes(4)));
     if(digits.length()>=6)others.add(new Other(p,r.getString(5),r.getLong(6),digits));
    }}
   }
   for(Other o:others){
    if(found.size()>=limit)break;
    if(own.stream().anyMatch(n->samePhoneDigits(n,o.digits())))found.computeIfAbsent(o.patient(),p->{Map<String,Object> m=new LinkedHashMap<>();
     m.put("patientId",p.toString());m.put("candidateRevision",o.revision());m.put("identityStatus",o.status());m.put("basis","SAME_PHONE");return m;});
   }
   if(!own.isEmpty())event(c,a,null,patient,null,"READ",null,null,now);
   return PatientIdentityJdbc.numbered(c,new ArrayList<>(found.values()),"patientId","patientNumber");
  });
 }
 /** The same number, also when one of the two carries the country code (9 digits or more in common at the end). */
 private static boolean samePhoneDigits(String x,String y){return x.equals(y)||x.length()>=9&&y.endsWith(x)||y.length()>=9&&x.endsWith(y);}
 private static String digitsOf(String v){
  if(v==null)return "";
  StringBuilder b=new StringBuilder();
  for(int i=0;i<v.length();i++){char ch=v.charAt(i);if(Character.isDigit(ch))b.append(ch);}
  return b.toString();
 }
 /**
  * Search by a phone number held as a CONTACT attribute (the reception Patients page and M01-S01
  * already send {phone}). Contact values are sealed: the keyed token of the last nine digits (V1696) finds
  * the candidates among all patients; each one is opened inside the caller's scope and the digit
  * sequences are compared (exact, or a 9+ digit suffix either way, so a local number matches its
  * +country form). Rows from before V1696 have no token and are opened one by one, newest first. Same capability, rate limit and audit as name search; the
  * searched number itself is never stored.
  */
 public List<Map<String,Object>> searchByPhone(TrustedAccessContext a,String phone,Instant now){
  String digits=digitsOf(phone);
  if(digits.length()<6||digits.length()>20)throw no("invalid_lookup");
  return searched(a,now,(c,ids)->{
   List<Map<String,Object>> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT t.patient_id,t.attribute_id,t.envelope_key_id,t.envelope,m.identity_status,m.revision "+
    "FROM patient_identity_attributes t JOIN patient_master_index m ON m.tenant_id=t.tenant_id AND m.patient_id=t.patient_id "+
    "WHERE t.tenant_id=? AND t.facility_id=? AND t.status='ACTIVE' AND t.attribute_kind='CONTACT' AND "+OWN_CONTACT+" AND m.identity_status<>'MERGED' "+
    "AND (t.search_token=? OR t.search_token IS NULL) ORDER BY t.created_at DESC,t.attribute_id LIMIT 20000")){
    bind(s,a.tenantId(),a.facilityId(),phoneToken(a,digits));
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
  * Search by the number of the hospital's earlier paper file, kept as an IDENTIFIER attribute. Like phone numbers the values are sealed and found by
  * their keyed token (V1696), then opened inside the caller's scope and compared without spaces, punctuation or case. Same capability, rate limit and audit as the other modes.
  */
 public List<Map<String,Object>> searchByFileNumber(TrustedAccessContext a,String number,Instant now){
  String wanted=fileKey(number);
  if(wanted.length()<2||wanted.length()>60)throw no("invalid_lookup");
  return searched(a,now,(c,ids)->{
   List<Map<String,Object>> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT t.patient_id,m.identity_status,m.revision,t.attribute_id,t.envelope_key_id,t.envelope "+
    "FROM patient_identity_attributes t JOIN patient_master_index m ON m.tenant_id=t.tenant_id AND m.patient_id=t.patient_id "+
    "WHERE t.tenant_id=? AND t.facility_id=? AND t.status='ACTIVE' AND t.attribute_kind='IDENTIFIER' AND t.code=? AND m.identity_status<>'MERGED' "+
    "AND (t.search_token=? OR t.search_token IS NULL) ORDER BY t.created_at DESC,t.attribute_id LIMIT 50000")){
    bind(s,a.tenantId(),a.facilityId(),OLD_FILE,fileToken(a,wanted));
    try(ResultSet r=s.executeQuery()){while(r.next()&&items.size()<MAX_SEARCH_RESULTS){
     UUID patient=r.getObject(1,UUID.class);if(ids.contains(patient))continue;
     UUID id=r.getObject(4,UUID.class);String keyId=r.getString(5);
     try{Object v=PatientRegistryHttpHandler.parse(LongitudinalEnvelopeCrypto.open(ctx(a,patient,id,keyId),new LongitudinalEnvelopeCrypto.Envelope(keyId,r.getBytes(6)),keys.envelope().resolve(keyId))).get("value");
      if(!(v instanceof String str)||!fileKey(str).equals(wanted))continue;}catch(RuntimeException undecryptable){continue;}
     items.add(hit(r,ids,"OLD_FILE_NUMBER"));
    }}
   }
   return items;
  });
 }
 private static String fileKey(String v){return v==null?"":v.replaceAll("[^\\p{L}\\p{N}]+","").toUpperCase(Locale.ROOT);}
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
    "FROM patient_identity_attributes t WHERE t.tenant_id=? AND t.facility_id=? AND t.status='ACTIVE' AND t.attribute_kind='CONTACT' AND "+OWN_CONTACT+" AND t.patient_id=ANY(?) "+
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
  * Search by the hospital patient number, typed or scanned (see {@link PatientNumberQuery}). The number of a merged record finds the record that was
  * kept, with basis MERGED_PATIENT_NUMBER. Same capability, rate limit and audit as the other modes.
  */
 public List<Map<String,Object>> searchByPatientNumber(TrustedAccessContext a,String typed,Instant now){
  PatientNumberQuery q=PatientNumberQuery.parse(typed);
  if(q==null)throw no("invalid_lookup");
  return searched(a,now,(c,ids)->{
   List<Map<String,Object>> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("WITH RECURSIVE kept AS (SELECT m.patient_id,m.identity_status,m.revision,m.merged_into_patient_id,0 AS depth,n.sequence_value "+
    "FROM patient_hospital_numbers n JOIN patient_master_index m ON m.tenant_id=n.tenant_id AND m.patient_id=n.patient_id "+
    "WHERE n.tenant_id=? AND n.facility_id=? AND n.sequence_value=ANY(?) AND (? OR split_part(n.patient_number,'-',1)||'|'||n.sequence_value=ANY(?)) "+
    "UNION ALL SELECT t.patient_id,t.identity_status,t.revision,t.merged_into_patient_id,k.depth+1,k.sequence_value FROM kept k "+
    "JOIN patient_master_index t ON t.tenant_id=? AND t.home_facility_id=? AND t.patient_id=k.merged_into_patient_id WHERE k.identity_status='MERGED' AND k.depth<20) "+
    "SELECT patient_id,identity_status,revision,min(depth) FROM kept WHERE identity_status<>'MERGED' GROUP BY patient_id,identity_status,revision ORDER BY min(depth),min(sequence_value) LIMIT "+MAX_SEARCH_RESULTS)){
    s.setQueryTimeout(5);
    s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setArray(3,c.createArrayOf("int8",q.counts().toArray(Long[]::new)));s.setBoolean(4,q.anyPrefix());
    s.setArray(5,c.createArrayOf("text",q.keys().toArray()));s.setObject(6,a.tenantId());s.setObject(7,a.facilityId());
    try(ResultSet r=s.executeQuery()){while(r.next())items.add(hit(r,ids,r.getInt(4)==0?"PATIENT_NUMBER":"MERGED_PATIENT_NUMBER"));}
   }
   return items;
  });
 }
 /**
  * Search by the short record reference older papers carry (the first block of the patient
  * reference, upper case on paper; replaced by the patient number on 23 December 2026). The prefix is matched against the reference inside the actor's
  * tenant and home facility; at most MAX_SEARCH_RESULTS rows, audited like every other search.
  */
 public List<Map<String,Object>> searchByRecordPrefix(TrustedAccessContext a,String prefix,Instant now){
  if(prefix==null||!prefix.matches("[0-9a-fA-F]{8}"))throw no("invalid_lookup");
  // The first block is the top of the reference: a range of the primary key, where a comparison as text read every patient.
  String head=prefix.toLowerCase(Locale.ROOT);
  UUID first=UUID.fromString(head+"-0000-0000-0000-000000000000"),last=UUID.fromString(head+"-ffff-ffff-ffff-ffffffffffff");
  return searched(a,now,(c,ids)->{
   List<Map<String,Object>> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT patient_id,identity_status,revision FROM patient_master_index "+
    "WHERE tenant_id=? AND home_facility_id=? AND patient_id BETWEEN ? AND ? AND identity_status<>'MERGED' ORDER BY patient_id LIMIT "+MAX_SEARCH_RESULTS)){
    bind(s,a.tenantId(),a.facilityId(),first,last);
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
