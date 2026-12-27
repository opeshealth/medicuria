package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.api.PractitionerReads;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 practitioner registry and professional credentials (V177). Codes (profession, credential, privilege) come from the hospital and are only shape-checked.
 * A credential is recorded by one person, verified or rejected by another who is not the practitioner, and revoked once. Revocation closes every privilege that
 * rests on it in the same transaction; a signature already holding such a privilege commits first. Each change writes one outbox event in its transaction.
 */
public final class PractitionerRegistryJdbc {
 public static final class Refused extends RuntimeException {
  public Refused(String code){super(code);}
  public String code(){return getMessage();}
 }
 public record Practitioner(UUID practitionerId,String displayName,String professionCode){}
 public record Credential(UUID practitionerId,String credentialCode,String issuingBody,String number,String evidenceRef,Instant validFrom,Instant validUntil){}
 public record Result(UUID id,boolean replayed){}
 private static final Pattern CODE=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$"),EVIDENCE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$"),
  NUMBER=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9 :/_.\\-]{0,79}$"),NAME=Pattern.compile("^[^\\p{Cntrl}<>]{2,200}$");
 private final BedOccupancyJdbc.Connections connections;
 public PractitionerRegistryJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(Refused r){try{c.rollback();}catch(SQLException ignored){/* the refusal is reported */}throw r;}
   catch(SQLException e){
    try{c.rollback();}catch(SQLException ignored){/* the original failure is reported */}
    throw new Refused(switch(e.getSQLState()==null?"":e.getSQLState()){case "23505"->"conflict";case "42501"->"forbidden";case "23514","23503","23502"->"constraint_violation";default->"unavailable";});
   }
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static boolean no(Pattern p,String v){return v==null||!p.matcher(v).matches();}
 private static PreparedStatement bind(Connection c,String sql,Object... values) throws SQLException {
  PreparedStatement s=c.prepareStatement(sql);
  s.setQueryTimeout(5);
  for(int i=0;i<values.length;i++){if(values[i] instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,values[i]);}
  return s;
 }
 private static int exec(Connection c,String sql,Object... values) throws SQLException {try(PreparedStatement s=bind(c,sql,values)){return s.executeUpdate();}}
 private static List<Map<String,Object>> rows(Connection c,String sql,Object... values) throws SQLException {
  try(PreparedStatement s=bind(c,sql,values);ResultSet r=s.executeQuery()){
   var out=new ArrayList<Map<String,Object>>();var m=r.getMetaData();
   while(r.next()){
    var row=new LinkedHashMap<String,Object>();
    for(int i=1;i<=m.getColumnCount();i++){Object v=r.getObject(i);row.put(m.getColumnLabel(i),v instanceof Timestamp t?t.toInstant().toString():v==null?null:v.toString());}
    out.add(row);
   }
   return out;
  }
 }
 private static void outbox(Connection c,TrustedAccessContext a,UUID id,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'practitioner_credential',?,1,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),id,type,correlation);
 }

 private static final String REGISTER_ENTRY_AUTHORITY="medicuria:m05/practitioner-register-entry";
 /**
  * The register entry: a name and a profession, nothing more. It is no licence and gives no right, so whoever staffs the consultation points
  * (consultation:manage) may also make it when assigning a person. Credentials keep authority:record alone; nobody enters themselves.
  */
 public Result practitioner(TrustedAccessContext a,UUID command,Practitioner p){
  if(!a.capabilities().contains("consultation:manage"))need(a,"authority:record");
  if(command==null||p==null||p.practitionerId()==null||no(NAME,p.displayName())||!p.displayName().equals(p.displayName().strip())||no(CODE,p.professionCode()))throw new Refused("invalid_practitioner");
  if(a.actorId().equals(p.practitionerId()))throw new Refused("self_record_refused");
  return tx(c->{
   var prior=rows(c,"SELECT practitioner_id,display_name,profession_code FROM practitioner_registry WHERE command_id=?",command);
   if(!prior.isEmpty()){
    if(!prior.getFirst().equals(Map.of("practitioner_id",p.practitionerId().toString(),"display_name",p.displayName(),"profession_code",p.professionCode())))throw new Refused("command_id_reused");
    return new Result(p.practitionerId(),true);
   }
   exec(c,"INSERT INTO practitioner_registry(tenant_id,facility_id,practitioner_id,command_id,display_name,profession_code,recorded_by) VALUES(?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),p.practitionerId(),command,p.displayName(),p.professionCode(),a.actorId());
   outbox(c,a,p.practitionerId(),"authority.practitioner_recorded",command);
   SafetyAudit.record(c,a,null,"M05","authority.practitioner.record",command,REGISTER_ENTRY_AUTHORITY,"OK","register_entry");
   return new Result(p.practitionerId(),false);
  });
 }
 /** Records a diploma or licence. Needs authority:record, and nobody records their own. The record and its event are one transaction. */
 public Result credential(TrustedAccessContext a,UUID command,Credential n){
  need(a,"authority:record");
  if(command==null||n==null||n.practitionerId()==null||no(CODE,n.credentialCode())||no(NAME,n.issuingBody())||no(NUMBER,n.number())||no(EVIDENCE,n.evidenceRef())||n.validFrom()==null
    ||n.validUntil()!=null&&!n.validUntil().isAfter(n.validFrom()))throw new Refused("invalid_credential");
  if(a.actorId().equals(n.practitionerId()))throw new Refused("self_record_refused");
  return tx(c->{
   var prior=rows(c,"SELECT credential_id,practitioner_id,credential_code,issuing_body,credential_number,evidence_ref,valid_from,valid_until FROM practitioner_credentials WHERE command_id=?",command);
   if(!prior.isEmpty()){
    var r=prior.getFirst();
    if(!List.of(n.practitionerId().toString(),n.credentialCode(),n.issuingBody(),n.number(),n.evidenceRef(),n.validFrom().toString(),String.valueOf(n.validUntil()))
      .equals(List.of(r.get("practitioner_id"),r.get("credential_code"),r.get("issuing_body"),r.get("credential_number"),r.get("evidence_ref"),r.get("valid_from"),String.valueOf(r.get("valid_until")))))
     throw new Refused("command_id_reused");
    return new Result(UUID.fromString((String)r.get("credential_id")),true);
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO practitioner_credentials(tenant_id,facility_id,credential_id,command_id,practitioner_id,credential_code,issuing_body,credential_number,evidence_ref,valid_from,valid_until,recorded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,n.practitionerId(),n.credentialCode(),n.issuingBody(),n.number(),n.evidenceRef(),n.validFrom(),n.validUntil(),a.actorId());
   outbox(c,a,id,"authority.credential_recorded",command);
   return new Result(id,false);
  });
 }
 private static Map<String,Object> locked(Connection c,UUID id) throws SQLException {
  var r=rows(c,"SELECT practitioner_id,recorded_by,verification,verified_by,verification_ref,revoked_at,revoked_by,revoke_reason FROM practitioner_credentials WHERE credential_id=? FOR NO KEY UPDATE",id);
  if(r.isEmpty())throw new Refused("not_found");
  return r.getFirst();
 }
 /** Never the practitioner; nor the person who entered the credential, unless the rule practitioner.credential_second_person is off. The answer is final; repeating the same decision changes nothing. */
 public Result verify(TrustedAccessContext a,UUID id,boolean verified,String evidenceRef){
  need(a,"authority:verify");
  if(no(EVIDENCE,evidenceRef))throw new Refused("invalid_credential");
  return tx(c->{
   var r=locked(c,id);String actor=a.actorId().toString(),outcome=verified?"VERIFIED":"REJECTED";
   if(actor.equals(r.get("practitioner_id"))||(actor.equals(r.get("recorded_by"))&&org.medicuria.workflowrules.WorkflowRules.on(c,a,org.medicuria.workflowrules.WorkflowRule.PRACTITIONER_CREDENTIAL_SECOND_PERSON)))throw new Refused("second_person_required");
   if(r.get("verification")!=null){
    if(outcome.equals(r.get("verification"))&&actor.equals(r.get("verified_by"))&&evidenceRef.equals(r.get("verification_ref")))return new Result(id,true);
    throw new Refused("already_decided");
   }
   exec(c,"UPDATE practitioner_credentials SET verification=?,verification_ref=?,verified_by=?,verified_at=clock_timestamp() WHERE credential_id=?",outcome,evidenceRef,a.actorId(),id);
   outbox(c,a,id,verified?"authority.credential_verified":"authority.credential_rejected",UUID.randomUUID());
   return new Result(id,false);
  });
 }
 /**
  * Withdraws a verified credential. Needs authority:verify. The database closes every privilege that depended on it, and each closed privilege gets its
  * own event.
  */
 public Result revoke(TrustedAccessContext a,UUID id,String reason){
  need(a,"authority:verify");
  if(no(CODE,reason))throw new Refused("invalid_reason");
  return tx(c->{
   var r=locked(c,id);
   if(r.get("revoked_at")!=null){
    if(a.actorId().toString().equals(r.get("revoked_by"))&&reason.equals(r.get("revoke_reason")))return new Result(id,true);
    throw new Refused("already_revoked");
   }
   if(!"VERIFIED".equals(r.get("verification")))throw new Refused("credential_not_verified");
   var open=rows(c,"SELECT grant_id FROM professional_authority_grants WHERE credential_id=? AND revoked_at IS NULL",id);
   exec(c,"UPDATE practitioner_credentials SET revoked_by=?,revoked_at=clock_timestamp(),revoke_reason=? WHERE credential_id=?",a.actorId(),reason,id);
   outbox(c,a,id,"authority.credential_revoked",UUID.randomUUID());
   for(var g:open)exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) "
    +"SELECT ?,?,?,'professional_authority',?,1,'authority.revoked',1,?,'{}'::jsonb WHERE EXISTS(SELECT 1 FROM professional_authority_grants WHERE grant_id=? AND revoke_reason='CREDENTIAL_REVOKED')",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),UUID.fromString((String)g.get("grant_id")),id,UUID.fromString((String)g.get("grant_id")));
   return new Result(id,false);
  });
 }
 public List<Map<String,Object>> list(TrustedAccessContext a){
  need(a,"authority:read");
  return tx(c->rows(c,"SELECT practitioner_id AS \"practitionerId\","+PractitionerReads.withoutMarker("display_name")+" AS \"displayName\",profession_code AS \"professionCode\",recorded_at AS \"recordedAt\" FROM practitioner_registry ORDER BY display_name,practitioner_id LIMIT 500"));
 }
 /** The full entry of one person. Needs authority:read. */
 public Map<String,Object> details(TrustedAccessContext a,UUID practitioner){
  need(a,"authority:read");
  return tx(c->{
   var p=rows(c,"SELECT practitioner_id AS \"practitionerId\","+PractitionerReads.withoutMarker("display_name")+" AS \"displayName\",profession_code AS \"professionCode\",recorded_at AS \"recordedAt\" FROM practitioner_registry WHERE practitioner_id=?",practitioner);
   if(p.isEmpty())throw new Refused("not_found");
   var out=new LinkedHashMap<String,Object>(p.getFirst());
   out.put("credentials",rows(c,"SELECT credential_id AS \"credentialId\",credential_code AS \"credentialCode\","+PractitionerReads.withoutMarker("issuing_body")+" AS \"issuingBody\",credential_number AS \"number\",evidence_ref AS \"evidenceRef\",valid_from AS \"validFrom\","
    +"valid_until AS \"validUntil\",recorded_by AS \"recordedBy\",verified_by AS \"verifiedBy\",verified_at AS \"verifiedAt\",revoked_at AS \"revokedAt\",revoke_reason AS \"revokeReason\","
    +"CASE WHEN revoked_at IS NOT NULL THEN 'REVOKED' WHEN verification='REJECTED' THEN 'REJECTED' WHEN verification IS NULL THEN 'UNVERIFIED' WHEN valid_until<=clock_timestamp() THEN 'EXPIRED' "
    +"WHEN valid_from>clock_timestamp() THEN 'NOT_YET_VALID' ELSE 'VERIFIED' END AS status FROM practitioner_credentials WHERE practitioner_id=? ORDER BY recorded_at DESC,credential_id LIMIT 200",practitioner));
   out.put("privileges",rows(c,"SELECT grant_id AS \"grantId\",credential_id AS \"credentialId\",privilege_code AS \"privilegeCode\",valid_from AS \"validFrom\",valid_until AS \"validUntil\",granted_by AS \"grantedBy\",granted_at AS \"grantedAt\","
    +"revoked_at AS \"revokedAt\",revoke_reason AS \"revokeReason\",CASE WHEN revoked_at IS NOT NULL THEN 'REVOKED' WHEN valid_until<=clock_timestamp() THEN 'EXPIRED' WHEN valid_from>clock_timestamp() THEN 'NOT_YET_VALID' ELSE 'ACTIVE' END AS status "
    +"FROM professional_authority_grants WHERE practitioner_id=? ORDER BY granted_at DESC,grant_id LIMIT 200",practitioner));
   return out;
  });
 }
 // ---- authority.workByJobAllowed (V1214)
 /** The rights the setting opens. Nobody grants something to themselves: a person whose job holds one of them may not switch it on. */
 private static final Set<String> OPENED_BY_JOB=Set.of("note.sign","note.cosign","lab:verify","medication:check","medication:administer","medication:dose:outcome","medication:witness","medication:correct");
 private static final String JOB_SETTING_AUTHORITY="medicuria:m05/work-by-job-setting";
 /** Changes this one setting and nothing else: unlike authority:grant it never grants a privilege to a person. Held by the hospital director. */
 private static final String JOB_SETTING_RIGHT="authority:work_by_job";
 private static boolean mayChangeJobSetting(TrustedAccessContext a){return a.capabilities().contains("authority:grant")||a.capabilities().contains(JOB_SETTING_RIGHT);}
 private static Map<String,Object> jobSetting(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=bind(c,"SELECT version,work_by_job,changed_by,changed_at,reason_code FROM professional_authority_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",a.tenantId(),a.facilityId());ResultSet r=s.executeQuery()){
   var out=new LinkedHashMap<String,Object>();boolean set=r.next();   // version 0: nobody has decided, which means off
   out.put("version",set?r.getLong(1):0L);out.put("workByJobAllowed",set&&r.getBoolean(2));
   out.put("changedBy",set?r.getString(3):null);out.put("changedAt",set?r.getTimestamp(4).toInstant().toString():null);
   out.put("reasonCode",set?r.getString(5):null);
   return out;
  }
 }
 /** The setting, and the people who worked by job, latest first: their registration is still to be recorded and checked. */
 public Map<String,Object> workByJob(TrustedAccessContext a){
  if(!a.capabilities().contains(JOB_SETTING_RIGHT))need(a,"authority:read");
  return tx(c->{
   var out=jobSetting(c,a);
   out.put("mayChange",mayChangeJobSetting(a));out.put("mayTurnOn",mayChangeJobSetting(a)&&Collections.disjoint(a.capabilities(),OPENED_BY_JOB));   // for the screen; the change checks again
   out.put("registrationNotVerified",rows(c,"SELECT practitioner_id AS \"practitionerId\",operation,count(*) AS acts,max(used_at) AS \"lastAt\" FROM professional_authority_job_uses "
    +"GROUP BY 1,2 ORDER BY 4 DESC,1,2 LIMIT 500"));
   return out;
  });
 }
 /** Audited, versioned, idempotent by command id. The new choice applies to the next act; what was done keeps its stamp. */
 public Map<String,Object> changeWorkByJob(TrustedAccessContext a,UUID command,long expected,boolean allowed,String reason){
  if(!mayChangeJobSetting(a))need(a,"authority:grant");
  if(no(CODE,reason))throw new Refused("invalid_reason");
  if(allowed&&!Collections.disjoint(a.capabilities(),OPENED_BY_JOB))throw new Refused("self_grant_refused");
  return tx(c->{
   try(PreparedStatement s=bind(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))","work-by-job|"+a.tenantId()+"|"+a.facilityId())){s.execute();}
   var prior=rows(c,"SELECT version,work_by_job,reason_code,changed_by FROM professional_authority_settings WHERE command_id=?",command);
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    if(!String.valueOf(allowed).equals(p.get("work_by_job"))||!reason.equals(p.get("reason_code"))||!a.actorId().toString().equals(p.get("changed_by"))||!String.valueOf(expected+1).equals(p.get("version")))throw new Refused("command_id_reused");
    return jobSetting(c,a);
   }
   if((Long)jobSetting(c,a).get("version")!=expected)throw new Refused("conflict");
   exec(c,"INSERT INTO professional_authority_settings(tenant_id,facility_id,version,command_id,work_by_job,reason_code,changed_by) VALUES(?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),expected+1,command,allowed,reason,a.actorId());
   SafetyAudit.record(c,a,null,"M05","authority.work_by_job.change",command,JOB_SETTING_AUTHORITY,"OK",allowed?"switched_on":"switched_off");
   return jobSetting(c,a);
  });
 }
 /** The caller's own current privilege codes in the caller's facility, read with the database clock, and that clock. */
 public record Current(Instant databaseTime,List<String> codes){}
 /** The caller's own privileges in force, by the clock of the database. The signature of a document rests on this list. */
 public Current current(TrustedAccessContext a){
  return tx(c->{
   var now=rows(c,"SELECT clock_timestamp() AS t").getFirst();
   return new Current(Instant.parse((String)now.get("t")),rows(c,"SELECT DISTINCT privilege_code AS code FROM professional_authority_grants WHERE practitioner_id=? AND revoked_at IS NULL "
    +"AND valid_from<=clock_timestamp() AND (valid_until IS NULL OR valid_until>clock_timestamp()) ORDER BY 1 LIMIT 64",a.actorId()).stream().map(r->(String)r.get("code")).toList());
  });
 }
}
