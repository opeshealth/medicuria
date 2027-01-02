package org.medicuria.registration;

import java.sql.*;
import java.text.Normalizer;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.registration.PatientIdentityJdbc.*;
import org.medicuria.security.TrustedAccessContext;
import static org.medicuria.registration.PatientIdentityJdbc.*;

/**
 * M01 local identity proofs and provisional identities (owner decision 19). During authorised registration work a clerk checks the person in front of them and Medicuria issues
 * a signed proof for one purpose. The server decides the assurance level from the M01 record, never from the request. No external identity service is used.
 * Two people stand behind a VERIFIED identity: the registrar and the different person who verified it. Behind a PROVISIONAL one there is only the registrar,
 * who therefore cannot use it alone (V172 and M02 V013 enforce the same rule).
 */
public final class PatientIdentityProofService {
 public static final String ISSUE="patient:identity-proof";
 static final Set<String> PURPOSES=Set.of("BOOK","WAITLIST","ARRIVAL"),KINDS=Set.of("DEMOGRAPHICS","MRN","DOCUMENT","GUARDIAN","PROVISIONAL_RECORD");
 private static final Set<String> RELATIONS=Set.of("MOTHER","FATHER","LEGAL_GUARDIAN","NEXT_OF_KIN"),REASONS=Set.of("NEWBORN","UNIDENTIFIED","UNDOCUMENTED");
 /** Compares a presented identifier with the stored, encrypted ones. Returns the matching attribute id, or null when none matches. */
 public interface IdentifierCheck { UUID match(TrustedAccessContext a,UUID patient,String code,String value,Instant now); }
 public static final IdentifierCheck NO_IDENTIFIERS=(a,p,c,v,n)->{throw new Refused("identifier_check_unavailable");};
 /** Checks a presented identifier against the patient's sealed attributes. Answers the attribute id, or null when nothing matches. */
 public static IdentifierCheck attributes(java.util.function.Function<TrustedAccessContext,PatientAttributeService> services){
  return (a,patient,code,value,now)->{
   for(Map<String,Object> m:services.apply(a).list(a,patient,now))
    if("IDENTIFIER".equals(m.get("kind"))&&code.equals(m.get("code"))&&m.get("fields") instanceof Map<?,?> f&&value.equals(f.get("value")))return UUID.fromString((String)m.get("attributeId"));
   return null;
  };
 }
 /** What the clerk checked. Only the fields of the chosen evidence kind are used. */
 public record Evidence(String kind,String ref,String legalName,LocalDate dateOfBirth,String identifierCode,String identifierValue,String guardianRelation,String documentType){}
 public record Issued(boolean replayed,UUID proofId,String purpose,String assurance,Instant presentBy,Instant validUntil,String token){}
 private record Proof(UUID id,UUID patient,long revision,String purpose,UUID actor,String assurance,String kind,String relation,String document,UUID approver,UUID coApprover,Instant issued,Instant presentBy,Instant validUntil,boolean registrarAlone){}
 private final PatientIdentityJdbc db;private final IdentityProofSigner signer;private final IdentifierCheck identifiers;
 public PatientIdentityProofService(RegistrationJdbc.Connections connections,IdentityProofSigner signer,IdentifierCheck identifiers){
  db=new PatientIdentityJdbc(connections);this.signer=signer;this.identifiers=Objects.requireNonNull(identifiers);
 }
 private static Refused no(String c){return new Refused(c);}
 static String plain(String v){return v==null?"":Normalizer.normalize(v,Normalizer.Form.NFKC).strip().replaceAll("\\s+"," ").toLowerCase(Locale.ROOT);}

 /**
  * Issues one signed proof for one purpose, after checking the evidence against the record.
  * Refuses a merged or deceased patient, evidence the hospital does not accept, and a proof by the registrar alone when the hospital forbids it.
  * Writes the proof, its event and the outbox row in one transaction. A retry signs the stored proof again, unless it expired or was revoked.
  */
 public Issued issue(TrustedAccessContext a,UUID command,UUID patient,String purpose,Evidence e,Instant clock){
  need(a,ISSUE);
  if(signer==null)throw no("proof_issuer_not_configured");
  Instant now=clock.truncatedTo(ChronoUnit.MICROS);
  if(!PURPOSES.contains(purpose==null?"":purpose)||e==null||!KINDS.contains(e.kind()==null?"":e.kind()))throw no("invalid_evidence");
  String ref=null,relation=null;
  switch(e.kind()){
   case "DOCUMENT"->{ref=evidence(e.ref());if(e.documentType()==null||!e.documentType().matches("[A-Z][A-Z0-9_]{1,39}"))throw no("invalid_evidence");}
   case "GUARDIAN"->{ref=evidence(e.ref());relation=e.guardianRelation();if(relation==null||!RELATIONS.contains(relation))throw no("invalid_evidence");}
   case "MRN"->{
    if(e.identifierCode()==null||e.identifierValue()==null||e.identifierValue().isBlank())throw no("invalid_evidence");
    // Decrypting may call a key service, so it happens before the proof transaction opens.
    UUID attribute=identifiers.match(a,patient,e.identifierCode(),e.identifierValue().strip(),now);
    if(attribute==null)throw no("evidence_mismatch");
    ref="identifier:"+attribute;
   }
   default->{if(e.kind().equals("DEMOGRAPHICS")&&(plain(e.legalName()).isEmpty()||e.dateOfBirth()==null))throw no("invalid_evidence");}
  }
  final String evidenceRef=ref,guardian=relation,document=e.kind().equals("DOCUMENT")?e.documentType():null;
  boolean[] replayed={false};int[] intake={0};
  Proof p=db.tx(c->{
   if(db.recorded(c,a,command,patient,"IDENTITY_PROOF_ISSUED",null,evidenceRef,null)!=null){
    Proof old=load(c,command);
    if(!old.purpose().equals(purpose)||!old.kind().equals(e.kind())||!Objects.equals(old.relation(),guardian)||!Objects.equals(old.document(),document))throw no("command_id_reused");
    if(!now.isBefore(old.presentBy()))throw no("proof_expired");
    if(exists(c,"SELECT 1 FROM patient_identity_proof_revocations WHERE proof_id=?",old.id()))throw no("proof_revoked");
    replayed[0]=true;intake[0]=IdentityProofSettings.current(c).intakeMinutes();return old;
   }
   IdentityProofSettings set=IdentityProofSettings.current(c);
   if(!set.accepts(e.kind()))throw no("evidence_kind_not_accepted");
   if(document!=null&&!set.acceptsDocument(document))throw no("document_type_not_accepted");
   Master m=db.lock(c,patient);
   if("MERGED".equals(m.status()))throw no("patient_merged");
   if(org.medicuria.registration.api.DeathMarks.deceased(c,a.tenantId(),patient))throw no("patient_deceased");
   if(set.needsVerified(purpose)&&!"VERIFIED".equals(m.status()))throw no("verified_identity_required");
   if(e.kind().equals("DEMOGRAPHICS")&&!sameDemographics(c,patient,e))throw no("evidence_mismatch");
   if(e.kind().equals("PROVISIONAL_RECORD")&&(!"PROVISIONAL".equals(m.status())||!exists(c,"SELECT 1 FROM patient_provisional_reasons WHERE patient_id=?",patient)))throw no("provisional_reason_required");
   UUID registrar=one(c,"SELECT actor_id FROM patient_registration_audit WHERE patient_id=? ORDER BY recorded_at LIMIT 1",patient);
   if(registrar==null)throw no("registrar_unknown");
   boolean checked="VERIFIED".equals(m.status());
   UUID verifier=checked?one(c,"SELECT actor_id FROM patient_identity_events WHERE patient_id=? AND event_kind='IDENTITY_VERIFIED' ORDER BY recorded_at DESC LIMIT 1",patient):null;
   if(checked&&verifier==null)throw no("verifier_unknown");
   // One person registered and verified (the hospital allows it, V1543): the other service is told of no second person, so the proof is a provisional one.
   boolean verified=checked&&!verifier.equals(registrar);
   if(!verified)verifier=null;
   // Setting m01.identityProof.registrarMayProve; the database stamps the same choice on the row and checks it (V1401).
   if(!verified&&!set.registrarMayProve()&&registrar.equals(a.actorId()))throw no("second_person_required");
   Proof n=new Proof(UUID.randomUUID(),patient,m.revision(),purpose,a.actorId(),verified?"VERIFIED":"PROVISIONAL",e.kind(),guardian,document,registrar,verifier,now,now.plus(Duration.ofMinutes(set.presentMinutes())),now.plus(Duration.ofDays(verified?set.verifiedDays():set.provisionalDays())),!verified&&set.registrarMayProve());
   exec(c,"INSERT INTO patient_identity_proofs(tenant_id,facility_id,proof_id,command_id,patient_id,patient_revision,purpose,actor_id,assurance,evidence_kind,evidence_ref,guardian_relation,document_type,approved_by,co_approved_by,issued_at,present_by,valid_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),n.id(),command,patient,n.revision(),purpose,n.actor(),n.assurance(),n.kind(),evidenceRef,guardian,document,registrar,verifier,n.issued(),n.presentBy(),n.validUntil());
   intake[0]=set.intakeMinutes();
   db.event(c,a,command,patient,m.revision(),"IDENTITY_PROOF_ISSUED",null,evidenceRef,null,now);
   db.outbox(c,a,patient,m.revision(),"patient.identity.proof_issued",command);
   return n;
  });
  return new Issued(replayed[0],p.id(),p.purpose(),p.assurance(),p.presentBy(),p.validUntil(),signer.sign(payload(a,p,intake[0])));
 }
 /**
  * M01 merge or reversal (V207): every proof of this patient that has not expired is revoked in the transaction of the decision, with one event when any was.
  * Returns how many were revoked. Proofs are not changed; the revocation is its own row.
  */
 static int revokeOnIdentityChange(PatientIdentityJdbc db,Connection c,TrustedAccessContext a,UUID command,UUID patient,long revision,String reason,Instant now) throws SQLException {
  int n=exec(c,"INSERT INTO patient_identity_proof_revocations(tenant_id,facility_id,proof_id,patient_id,reason,command_id,revoked_by,revoked_at)"
   +" SELECT p.tenant_id,p.facility_id,p.proof_id,p.patient_id,?,?,?,? FROM patient_identity_proofs p WHERE p.patient_id=? AND p.valid_until>?"
   +" AND NOT EXISTS(SELECT 1 FROM patient_identity_proof_revocations r WHERE r.tenant_id=p.tenant_id AND r.facility_id=p.facility_id AND r.proof_id=p.proof_id)",
   reason,command,a.actorId(),now,patient,now);
  if(n>0)db.outbox(c,a,patient,revision,"patient.identity.proofs_revoked",command);
  return n;
 }
 /** The proof's content as JSON. The scheduling service reads these names, so they are a contract. */
 private static String payload(TrustedAccessContext a,Proof p,int intakeMinutes){
  StringBuilder b=new StringBuilder("{\"v\":1");
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("proofId",p.id());m.put("facility",a.facilityId());m.put("patient",p.patient());m.put("patientRevision",p.revision());m.put("purpose",p.purpose());m.put("actor",p.actor());m.put("assurance",p.assurance());
  m.put("evidenceKind",p.kind());m.put("approvedBy",p.approver());m.put("coApprovedBy",p.coApprover());m.put("issuedAt",p.issued());m.put("presentBy",p.presentBy());m.put("validUntil",p.validUntil());m.put("intakeMinutes",intakeMinutes);
  // Only when it applies, so that every other proof reads as before. Scheduling applies the same second-person rule and learns the exception here.
  if(p.registrarAlone())m.put("registrarAlone",true);
  // Every value is a UUID, a closed code, an instant, a number or true, so none needs escaping.
  m.forEach((k,v)->b.append(",\"").append(k).append("\":").append(v==null?"null":v instanceof Number||v instanceof Boolean?v.toString():"\""+v+"\""));
  return b.append('}').toString();
 }
 private static Proof load(Connection c,UUID command) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT proof_id,patient_id,patient_revision,purpose,actor_id,assurance,evidence_kind,guardian_relation,document_type,approved_by,co_approved_by,issued_at,present_by,valid_until,registrar_alone_allowed FROM patient_identity_proofs WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw no("unavailable");
    return new Proof(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getLong(3),r.getString(4),r.getObject(5,UUID.class),r.getString(6),r.getString(7),r.getString(8),r.getString(9),r.getObject(10,UUID.class),r.getObject(11,UUID.class),
     r.getTimestamp(12).toInstant(),r.getTimestamp(13).toInstant(),r.getTimestamp(14).toInstant(),r.getBoolean(15));}
  }
 }
 private static boolean sameDemographics(Connection c,UUID patient,Evidence e) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT legal_name,date_of_birth FROM patient_registration_demographics WHERE patient_id=?")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){return r.next()&&r.getDate(2)!=null&&r.getDate(2).toLocalDate().equals(e.dateOfBirth())&&!plain(r.getString(1)).isEmpty()&&plain(r.getString(1)).equals(plain(e.legalName()));}
  }
 }
 private static UUID one(Connection c,String sql,UUID id) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){s.setQueryTimeout(5);s.setObject(1,id);try(ResultSet r=s.executeQuery()){return r.next()?r.getObject(1,UUID.class):null;}}
 }
 private static boolean exists(Connection c,String sql,UUID id) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){s.setQueryTimeout(5);s.setObject(1,id);try(ResultSet r=s.executeQuery()){return r.next();}}
 }

 /** Records once why an identity is provisional. It is reconciled by the normal verification or reviewed merge, never by editing this row. */
 public Outcome recordReason(TrustedAccessContext a,UUID command,UUID patient,String reason,UUID mother,String noteRef,Instant now){
  need(a,"patient:register");
  if(reason==null||!REASONS.contains(reason)||(mother!=null&&(!"NEWBORN".equals(reason)||mother.equals(patient))))throw no("invalid_reason");
  if(noteRef!=null)evidence(noteRef);
  return db.tx(c->{
   Recorded done=db.recorded(c,a,command,patient,"PROVISIONAL_REASON_RECORDED",reason,noteRef,mother);
   if(done!=null)return new Outcome(true,done.revision());
   Master m;
   if(mother==null)m=db.lock(c,patient);
   else{Master[] pair=db.lockPair(c,patient,mother);m=pair[0];if("MERGED".equals(pair[1].status()))throw no("patient_merged");}
   if(!"PROVISIONAL".equals(m.status()))throw no("not_provisional");
   if(exists(c,"SELECT 1 FROM patient_provisional_reasons WHERE patient_id=?",patient))throw no("conflict");
   writeReason(c,a,command,patient,m.revision(),reason,mother,noteRef,now);
   return new Outcome(false,m.revision());
  });
 }
 /** The reason, its event and its outbox row, in the caller's transaction. */
 private void writeReason(Connection c,TrustedAccessContext a,UUID command,UUID patient,long revision,String reason,UUID mother,String noteRef,Instant now) throws SQLException {
  exec(c,"INSERT INTO patient_provisional_reasons(tenant_id,facility_id,patient_id,reason,mother_patient_id,note_ref,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),patient,reason,mother,noteRef,a.actorId(),now);
  db.event(c,a,command,patient,revision,"PROVISIONAL_REASON_RECORDED",reason,noteRef,mother,now);
  db.outbox(c,a,patient,revision,"patient.provisional.reason_recorded",command);
 }
 /** What one press of the button did: how many people were put on the list, and whether others still wait for a next press. */
 public record Listed(int recorded,boolean more){}
 /**
  * Emergency patients registered without a name before the intake wrote the reason itself: they are on no list, so nobody is asked to identify them.
  * The records office puts them on it. Each person gets the reason UNIDENTIFIED with an event of their own, in the name of the person who pressed.
  * At most {@link #MAX_PROVISIONAL} people at a time. Pressed again, it finds only those who still have no reason, so nobody is recorded twice.
  */
 public Listed listUnidentified(TrustedAccessContext a,UUID command,org.medicuria.registration.api.EmergencyArrivals arrivals,Instant now){
  need(a,"patient:register");
  return db.tx(c->{
   List<UUID> waiting=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT m.patient_id FROM patient_master_index m JOIN patient_registration_demographics d ON d.tenant_id=m.tenant_id AND d.patient_id=m.patient_id "
     +"WHERE m.tenant_id=? AND m.home_facility_id=? AND m.identity_status='PROVISIONAL' AND COALESCE(btrim(d.legal_name),'')='' AND m.patient_id=ANY(?) "
     +"AND NOT EXISTS(SELECT 1 FROM patient_provisional_reasons p WHERE p.tenant_id=m.tenant_id AND p.patient_id=m.patient_id) ORDER BY m.patient_id LIMIT "+(MAX_PROVISIONAL+1))){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setArray(3,c.createArrayOf("uuid",arrivals.firstRegistered(c,a).toArray()));
    try(ResultSet r=s.executeQuery()){while(r.next())waiting.add(r.getObject(1,UUID.class));}
   }
   int recorded=0;
   for(UUID patient:waiting.subList(0,Math.min(waiting.size(),MAX_PROVISIONAL))){
    // Somebody may have verified, merged or explained this identity since the list was read.
    Master m=db.lock(c,patient);
    if(!"PROVISIONAL".equals(m.status())||exists(c,"SELECT 1 FROM patient_provisional_reasons WHERE patient_id=?",patient))continue;
    UUID each=UUID.nameUUIDFromBytes((command+"|"+patient).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    writeReason(c,a,each,patient,m.revision(),"UNIDENTIFIED",null,null,now);recorded++;
   }
   return new Listed(recorded,waiting.size()>MAX_PROVISIONAL);
  });
 }
 /** Largest and default page of the provisional worklist; {@code total} always counts every row. */
 static final int MAX_PROVISIONAL=200,DEFAULT_PROVISIONAL=200;
 /** First page with the default size, 200 as before paging (older callers and tests). */
 public Map<String,Object> unreconciled(TrustedAccessContext a){return unreconciled(a,DEFAULT_PROVISIONAL,null);}
 /**
  * Provisional identities with a recorded reason that nobody has verified or merged yet, oldest first, one keyset page at a time.
  * cursor: opaque base64url of "prov|recordedAt|patientId" of the last row of the previous page (null = first page); a bad one is invalid_cursor.
  * Answers {items, total, nextCursor?}: nextCursor only when more rows follow; total counts every such row of the facility, uncapped.
  */
 public Map<String,Object> unreconciled(TrustedAccessContext a,int limit,String cursor){
  need(a,"patient:read");
  if(limit<1||limit>MAX_PROVISIONAL)throw no("invalid_limit");
  final Instant afterAt;final UUID afterId;
  if(cursor==null||cursor.isEmpty()){afterAt=null;afterId=null;}
  else{
   if(!cursor.matches("[A-Za-z0-9_-]{20,120}"))throw no("invalid_cursor");
   try{
    String[] p=new String(Base64.getUrlDecoder().decode(cursor),java.nio.charset.StandardCharsets.UTF_8).split("[|]");
    if(p.length!=3||!p[0].equals("prov"))throw no("invalid_cursor");
    afterAt=Instant.parse(p[1]);afterId=UUID.fromString(p[2]);
   }catch(IllegalArgumentException|DateTimeException e){throw no("invalid_cursor");}
  }
  return db.tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();Instant lastAt=null;String lastId=null;
   // Explicit tenant and facility predicate on top of row-level security, so the page and its total name the same facility's rows.
   String from=" FROM patient_provisional_reasons p JOIN patient_master_index m ON m.tenant_id=p.tenant_id AND m.patient_id=p.patient_id WHERE m.identity_status='PROVISIONAL' AND p.tenant_id=? AND p.facility_id=?";
   // Keyset on (recorded_at, patient_id): stable under inserts, each row read once across pages. One extra row says whether more follow.
   try(PreparedStatement s=c.prepareStatement("SELECT p.patient_id,p.reason,p.mother_patient_id,p.recorded_at,m.revision"+from
     +(afterAt==null?"":" AND (p.recorded_at,p.patient_id)>(?,?)")+" ORDER BY p.recorded_at,p.patient_id LIMIT ?")){
    int i=1;s.setObject(i++,a.tenantId());s.setObject(i++,a.facilityId());
    if(afterAt!=null){s.setTimestamp(i++,Timestamp.from(afterAt));s.setObject(i++,afterId);}
    s.setInt(i,limit+1);s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     if(out.size()==limit){out.add(null);break;} // marker: a further row exists
     Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",r.getString(1));m.put("reason",r.getString(2));m.put("motherPatientId",r.getString(3));m.put("recordedAt",instant(r,4));m.put("revision",r.getLong(5));out.add(m);
     lastAt=r.getTimestamp(4).toInstant();lastId=r.getString(1);
    }}
   }
   boolean more=!out.isEmpty()&&out.get(out.size()-1)==null;
   if(more)out.remove(out.size()-1);
   // Uncapped count of the same rows: the reception report shows the true backlog whatever the page size.
   long total;
   try(PreparedStatement s=c.prepareStatement("SELECT count(*)"+from)){
    s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){r.next();total=r.getLong(1);}
   }
   PatientIdentityJdbc.numbered(c,out,"patientId","patientNumber","motherPatientId","motherPatientNumber");
   Map<String,Object> o=new LinkedHashMap<>();o.put("items",out);o.put("total",total);
   if(more)o.put("nextCursor",Base64.getUrlEncoder().withoutPadding().encodeToString(("prov|"+lastAt+"|"+lastId).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
   return o;
  });
 }
}
