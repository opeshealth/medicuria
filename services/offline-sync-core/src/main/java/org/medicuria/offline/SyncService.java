package org.medicuria.offline;

import static org.medicuria.offline.Db.m;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.medicuria.offline.Db.Reply;
import org.medicuria.offline.domain.Domain;
import org.medicuria.offline.domain.Domain.*;

/** Contracts, devices, authoritative heads, the sync protocol, conflicts and history. Never owns clinical data. */
@Service
public class SyncService {
 final Db db;
 static final int MAX_BATCH=50;
 /** Accepted by the sync envelope, not yet confirmed by the owning domain. Never reported as saved centrally. */
 static final String PENDING="ACCEPTED_PENDING_DOMAIN";
 static final Pattern FIELD=Pattern.compile("[a-z][a-z0-9_]{0,39}");
 static final Pattern HASH=Pattern.compile("[0-9a-f]{64}");
 public SyncService(Db db){this.db=db;}

 public record ContractRequest(String operationType,String recordType,String ownerDomain,boolean offlineAllowed,boolean requiresSafetyGate,boolean mergeable,int maxQueueAgeMinutes){}
 public record Decision(long expectedVersion,boolean approve){}
 public record DeviceRequest(String deviceKey,String label,UUID boundUser,int sessionMinutes,int queueLimit){}
 public record Revoke(long expectedVersion,String reason){}
 public record HeadRequest(String recordType,String recordKey,UUID ownerRef,String headHash){}
 public record RevisionRequest(long expectedVersion,String headHash,List<String> changedFields){}
 public record CommandIn(UUID commandId,long seq,String operationType,String recordType,String recordKey,long baseVersion,long baseEpoch,List<String> fields,
   Map<String,Object> payload,Instant createdLocalAt,Instant expiresAt){}
 public record BatchRequest(UUID deviceId,List<CommandIn> commands){}
 public record Resolution(long expectedVersion,String resolution,String reasonCode,String note,long expectedHeadVersion){}
 public record DomainConfirmation(long expectedVersion,String ownerDomain,String outcome,String domainRef,String reasonCode){}

 static <T> T req(T v){if(v==null)throw new Violation("malformed_request");return v;}
 static String lit(Collection<String> v){
  for(String f:v)if(!FIELD.matcher(f).matches())throw new Violation("invalid_field");
  return "{"+String.join(",",new TreeSet<>(v))+"}";
 }
 Timestamp ts(Instant i){return Timestamp.from(i);}

 // ------------------------------------------------------------------ contracts (B01)
 public Reply createContract(Actor a,UUID cmd,ContractRequest r){
  a.require(Perm.CONTRACT_MANAGE);req(r);
  if(!Domain.validOp(r.operationType())||!Domain.validKey(r.recordType())||r.ownerDomain()==null||r.ownerDomain().isBlank()||r.maxQueueAgeMinutes()<1||r.maxQueueAgeMinutes()>20160)
   throw new Violation("invalid_contract");
  if(r.requiresSafetyGate()&&r.offlineAllowed())throw new Violation("gate_means_online_only");
  return db.command(a,cmd,"CONTRACT_CREATE",r,()->{
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_offline.contracts(id,cell_id,facility_id,operation_type,record_type,owner_domain,offline_allowed,requires_safety_gate,mergeable,max_queue_age_minutes,status,created_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,'DRAFT',?,1)",id,a.cell(),a.facility(),r.operationType(),r.recordType(),r.ownerDomain().trim(),r.offlineAllowed(),r.requiresSafetyGate(),r.mergeable(),r.maxQueueAgeMinutes(),a.id());
   db.audit(a,cmd,"CONTRACT",id,"CREATE",null,"DRAFT",1,m("operation",r.operationType()));
   return new Reply(201,contract(id));
  });
 }
 Map<String,Object> contract(UUID id){return db.one("SELECT id,operation_type,record_type,owner_domain,offline_allowed,requires_safety_gate,mergeable,max_queue_age_minutes,status,created_by,approved_by,version FROM medicuria_offline.contracts WHERE id=?",id);}
 /** Approves or rejects the rules for one kind of offline work. By another person than their author, unless the hospital lets one person do both. */
 public Reply decideContract(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.CONTRACT_APPROVE);req(d);
  return db.command(a,cmd,"CONTRACT_DECIDE|"+id,d,()->{
   Map<String,Object> c=db.rows("SELECT * FROM medicuria_offline.contracts WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(((Number)c.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"DRAFT".equals(c.get("status")))throw new Violation("invalid_transition");
   if(FacilitySettings.needsAnother(a,c,"createdBy"))throw new Violation("approver_must_be_independent");
   SecondJobs.require(db,a);
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_offline.contracts SET status=?,approved_by=?,version=version+1 WHERE id=?",to,a.id(),id);
   db.audit(a,cmd,"CONTRACT",id,d.approve()?"APPROVE":"REJECT","DRAFT",to,d.expectedVersion()+1,m());
   return new Reply(200,contract(id));
  });
 }
 /** Which kinds of record may be written without the server. Also for whoever writes or approves these rules: no device and no patient record is in the list. */
 public List<Map<String,Object>> contracts(Actor a){
  if(!a.has(Perm.CONTRACT_MANAGE)&&!a.has(Perm.CONTRACT_APPROVE))a.require(Perm.SYNC_READ);
  return db.scoped(a,()->db.rows("SELECT id,operation_type,record_type,owner_domain,offline_allowed,requires_safety_gate,mergeable,max_queue_age_minutes,status,created_by,approved_by,version FROM medicuria_offline.contracts ORDER BY operation_type"));
 }

 // ------------------------------------------------------------------ devices (B02, B08)
 /** A device works without the server until its session ends: never longer than the hospital's setting device_session_minutes. Call inside the command. */
 private int longest(int asked){return (int)Math.min(asked,FacilitySettings.number(FacilitySettings.current(db),"device_session_minutes"));}
 /**
  * Registers a device for one user and returns a one-time code to enrol it. Only a hash of the code is kept in the device record. Needs the device
  * right.
  */
 public Reply registerDevice(Actor a,UUID cmd,DeviceRequest r){
  a.require(Perm.DEVICE_MANAGE);req(r);
  if(r.deviceKey()==null||!r.deviceKey().matches("[A-Za-z0-9][A-Za-z0-9_.-]{5,63}")||r.label()==null||r.label().isBlank()||r.boundUser()==null||
     r.sessionMinutes()<5||r.sessionMinutes()>1440||r.queueLimit()<1||r.queueLimit()>5000)throw new Violation("invalid_device");
  return db.command(a,cmd,"DEVICE_REGISTER",r,()->{
   UUID id=UUID.randomUUID();
   String code=newCode();
   int minutes=longest(r.sessionMinutes());
   db.jdbc.update("INSERT INTO medicuria_offline.devices(id,cell_id,facility_id,device_key,label,bound_user,status,session_expires_at,session_minutes,queue_limit,registered_by,version,enrollment_code_hash,enrollment_expires_at,enrollment_command_id) VALUES (?,?,?,?,?,?,'PENDING',?,?,?,?,1,?,?,?)",
    id,a.cell(),a.facility(),r.deviceKey(),r.label().trim(),r.boundUser(),ts(db.clock.instant().plus(Duration.ofMinutes(minutes))),minutes,r.queueLimit(),a.id(),codeHash(id,code),ts(db.clock.instant().plus(ENROLL_TTL)),cmd);
   db.audit(a,cmd,"DEVICE",id,"REGISTER",null,"PENDING",1,m());
   return new Reply(201,withEnrollment(device(id),code));
  });
 }

 // ---- two-step enrolment (maker-checker): the registrant receives a one-time code once; a DIFFERENT actor must present it before it expires.
 static final Duration ENROLL_TTL=Duration.ofMinutes(15);
 static final int ENROLL_MAX_ATTEMPTS=5;
 static final String CODE_ALPHABET="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
 static final java.security.SecureRandom RNG=new java.security.SecureRandom();
 public record EnrollmentVerification(String verificationCode){}
 public record EnrollmentReissue(long expectedVersion){}
 static String newCode(){
  StringBuilder b=new StringBuilder();
  for(int i=0;i<10;i++)b.append(CODE_ALPHABET.charAt(RNG.nextInt(CODE_ALPHABET.length())));
  return b.toString();
 }
 static String normalizeCode(String c){return c==null?"":c.trim().toUpperCase(Locale.ROOT).replace("-","").replace(" ","");}
 static String codeHash(UUID device,String code){return Db.sha("m38-enrol|"+device+"|"+normalizeCode(code));}
 Map<String,Object> withEnrollment(Map<String,Object> device,String code){
  Map<String,Object> out=new LinkedHashMap<>(device);
  out.put("enrollment",m("verificationCode",code.substring(0,5)+"-"+code.substring(5),"expiresAt",device.get("enrollmentExpiresAt"),"maxAttempts",ENROLL_MAX_ATTEMPTS));
  return out;
 }
 /** The plaintext code only ever exists in the registrant's one reply; once the challenge is closed the stored idempotent replay is scrubbed. */
 void scrubChallenge(Actor a,UUID commandId){
  if(commandId==null)return;
  db.jdbc.update("UPDATE medicuria_offline.command_idempotency SET response=response #- '{enrollment,verificationCode}' #- '{replacement,enrollment,verificationCode}' "+
   "WHERE cell_id=? AND facility_id=? AND command_id=? AND response IS NOT NULL",a.cell(),a.facility(),commandId);
 }
 static Reply refusal(int status,String code,Object... kv){
  Map<String,Object> m=m("error",code,"details",List.of());
  for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);
  return new Reply(status,m);
 }
 /** Second actor activates a PENDING device. Wrong code / expired / locked are COMMITTED refusals (the attempt counter must survive). */
 public Reply verifyEnrollment(Actor a,UUID cmd,UUID id,EnrollmentVerification r){
  a.require(Perm.DEVICE_MANAGE);req(r);
  String code=normalizeCode(r.verificationCode());
  if(code.length()!=10)throw new Violation("invalid_verification_code");
  return db.command(a,cmd,"DEVICE_VERIFY|"+id,Map.of("id",id.toString(),"codeDigest",Db.sha(code)),()->{
   Map<String,Object> d=db.rows("SELECT status,version,registered_by,bound_user,single_person_allowed,enrollment_code_hash,enrollment_expires_at,enrollment_attempts,enrollment_command_id,session_minutes FROM medicuria_offline.devices WHERE id=? FOR UPDATE",id)
    .stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(!"PENDING".equals(d.get("status")))throw new Violation("invalid_transition");
   if(FacilitySettings.needsAnother(a,d,"registeredBy")||(a.id().equals(d.get("registeredBy"))&&a.id().equals(d.get("boundUser"))))throw new Violation("enrollment_checker_must_be_independent");
   SecondJobs.require(db,a);
   Instant now=db.clock.instant();
   long v=((Number)d.get("version")).longValue();
   int attempts=((Number)d.get("enrollmentAttempts")).intValue();
   if(!Instant.parse((String)d.get("enrollmentExpiresAt")).isAfter(now))return refusal(422,"enrollment_expired");
   if(attempts>=ENROLL_MAX_ATTEMPTS)return refusal(422,"enrollment_locked");
   boolean match=java.security.MessageDigest.isEqual(codeHash(id,code).getBytes(java.nio.charset.StandardCharsets.UTF_8),String.valueOf(d.get("enrollmentCodeHash")).trim().getBytes(java.nio.charset.StandardCharsets.UTF_8));
   if(!match){
    db.jdbc.update("UPDATE medicuria_offline.devices SET enrollment_attempts=enrollment_attempts+1,version=version+1 WHERE id=?",id);
    db.audit(a,cmd,"DEVICE",id,"ENROLLMENT_REJECTED","PENDING","PENDING",v+1,m("attempt",attempts+1));
    return refusal(422,"enrollment_code_invalid","attemptsRemaining",ENROLL_MAX_ATTEMPTS-attempts-1);
   }
   int mins=((Number)d.get("sessionMinutes")).intValue();
   db.jdbc.update("UPDATE medicuria_offline.devices SET status='ACTIVE',verified_by=?,verified_at=?,enrollment_code_hash=NULL,session_expires_at=?,version=version+1 WHERE id=?",
    a.id(),ts(now),ts(now.plus(Duration.ofMinutes(mins))),id);
   db.audit(a,cmd,"DEVICE",id,"ENROLLMENT_VERIFIED","PENDING","ACTIVE",v+1,m("registeredBy",String.valueOf(d.get("registeredBy"))));
   scrubChallenge(a,(UUID)d.get("enrollmentCommandId"));
   return new Reply(200,device(id));
  });
 }
 /** The registrant asks for a fresh code (expired or locked challenge). Only while PENDING; resets the attempt counter. */
 public Reply reissueEnrollment(Actor a,UUID cmd,UUID id,EnrollmentReissue r){
  a.require(Perm.DEVICE_MANAGE);req(r);
  return db.command(a,cmd,"DEVICE_REISSUE|"+id,r,()->{
   Map<String,Object> d=db.rows("SELECT status,version,registered_by,enrollment_command_id FROM medicuria_offline.devices WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(((Number)d.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"PENDING".equals(d.get("status")))throw new Violation("invalid_transition");
   if(!a.id().equals(d.get("registeredBy")))throw new Violation("permission_denied");
   String code=newCode();
   scrubChallenge(a,(UUID)d.get("enrollmentCommandId"));
   db.jdbc.update("UPDATE medicuria_offline.devices SET enrollment_code_hash=?,enrollment_expires_at=?,enrollment_attempts=0,enrollment_command_id=?,version=version+1 WHERE id=?",
    codeHash(id,code),ts(db.clock.instant().plus(ENROLL_TTL)),cmd,id);
   db.audit(a,cmd,"DEVICE",id,"ENROLLMENT_REISSUED","PENDING","PENDING",r.expectedVersion()+1,m());
   return new Reply(200,withEnrollment(device(id),code));
  });
 }
 Map<String,Object> device(UUID id){return db.one(DEV+" WHERE d.id=?",id);}
 static final String DEV="SELECT d.id,d.device_key,d.label,d.bound_user,d.status,d.session_expires_at,d.queue_limit,d.last_seq,d.last_seen_at,d.revoke_reason,d.erase_requested_at,d.erase_confirmed_at,d.replaces_device_id,d.version,"+
  "d.registered_by,d.verified_by,d.verified_at,d.enrollment_expires_at,d.enrollment_attempts,"+
  "(SELECT count(*) FROM medicuria_offline.commands c WHERE c.device_id=d.id AND c.status='CONFLICT') AS open_conflicts,"+
  "(SELECT count(*) FROM medicuria_offline.commands c WHERE c.device_id=d.id) AS received FROM medicuria_offline.devices d";
 /** Blocks a device for good, with a reason, and asks it to erase its data. A device that was never enrolled holds none, so only its code is destroyed. */
 public Reply revokeDevice(Actor a,UUID cmd,UUID id,Revoke r){
  a.require(Perm.DEVICE_MANAGE);req(r);
  if(r.reason()==null||r.reason().trim().length()<5)throw new Violation("reason_required");
  return db.command(a,cmd,"DEVICE_REVOKE|"+id,r,()->{
   Map<String,Object> d=db.rows("SELECT status,version FROM medicuria_offline.devices WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(((Number)d.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if("REVOKED".equals(d.get("status")))throw new Violation("invalid_transition");
   boolean wasPending="PENDING".equals(d.get("status"));
   // a device that was never verified held no data, so it has nothing to erase; its challenge is destroyed
   db.jdbc.update("UPDATE medicuria_offline.devices SET status='REVOKED',revoked_by=?,revoke_reason=?,erase_requested_at="+(wasPending?"NULL":"clock_timestamp()")+",enrollment_code_hash=NULL,version=version+1 WHERE id=?",a.id(),r.reason().trim(),id);
   if(wasPending)scrubChallenge(a,(UUID)db.one("SELECT enrollment_command_id FROM medicuria_offline.devices WHERE id=?",id).get("enrollmentCommandId"));
   db.audit(a,cmd,"DEVICE",id,"REVOKE",(String)d.get("status"),"REVOKED",r.expectedVersion()+1,m());
   return new Reply(200,device(id));
  });
 }

 // ------------------------------------------------------------------ device lifecycle: session, replacement, remote erase
 public record Renew(long expectedVersion,int sessionMinutes){}
 public record Replace(long expectedVersion,String newDeviceKey,UUID newUser,String label,int sessionMinutes,int queueLimit,String reason){}
 /** Administrative session renewal for an ACTIVE device. Identity re-proof stays with P03; this only extends the server window. */
 public Reply renewSession(Actor a,UUID cmd,UUID id,Renew r){
  a.require(Perm.DEVICE_MANAGE);req(r);
  if(r.sessionMinutes()<5||r.sessionMinutes()>1440)throw new Violation("invalid_device");
  return db.command(a,cmd,"DEVICE_RENEW|"+id,r,()->{
   Map<String,Object> d=db.rows("SELECT status,version FROM medicuria_offline.devices WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(((Number)d.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"ACTIVE".equals(d.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_offline.devices SET session_expires_at=?,version=version+1 WHERE id=?",ts(db.clock.instant().plus(Duration.ofMinutes(longest(r.sessionMinutes())))),id);
   db.audit(a,cmd,"DEVICE",id,"RENEW_SESSION","ACTIVE","ACTIVE",r.expectedVersion()+1,m());
   return new Reply(200,device(id));
  });
 }
 /** The bound user ends their own device session immediately; queued evidence is kept and the device must be renewed. */
 public Reply logout(Actor a,UUID cmd,UUID id){
  a.require(Perm.SYNC_SUBMIT);
  return db.command(a,cmd,"DEVICE_LOGOUT|"+id,Map.of("id",id.toString()),()->{
   Map<String,Object> d=db.rows("SELECT status,version,bound_user FROM medicuria_offline.devices WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(!a.id().equals(d.get("boundUser")))throw new Violation("device_user_mismatch");
   if(!"ACTIVE".equals(d.get("status")))throw new Violation("invalid_transition");
   long v=((Number)d.get("version")).longValue();
   db.jdbc.update("UPDATE medicuria_offline.devices SET session_expires_at=?,version=version+1 WHERE id=?",ts(db.clock.instant()),id);
   db.audit(a,cmd,"DEVICE",id,"LOGOUT","ACTIVE","ACTIVE",v+1,m());
   return new Reply(200,device(id));
  });
 }
 /** Reassignment = atomically revoke the old device (erase requested) and enrol a replacement for the new user; bound_user never mutates. */
 public Reply replaceDevice(Actor a,UUID cmd,UUID id,Replace r){
  a.require(Perm.DEVICE_MANAGE);req(r);
  if(r.reason()==null||r.reason().trim().length()<5)throw new Violation("reason_required");
  if(r.newDeviceKey()==null||!r.newDeviceKey().matches("[A-Za-z0-9][A-Za-z0-9_.-]{5,63}")||r.label()==null||r.label().isBlank()||r.newUser()==null||
     r.sessionMinutes()<5||r.sessionMinutes()>1440||r.queueLimit()<1||r.queueLimit()>5000)throw new Violation("invalid_device");
  return db.command(a,cmd,"DEVICE_REPLACE|"+id,r,()->{
   Map<String,Object> d=db.rows("SELECT status,version,device_key FROM medicuria_offline.devices WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(((Number)d.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"ACTIVE".equals(d.get("status")))throw new Violation("invalid_transition");
   if(r.newDeviceKey().equals(d.get("deviceKey")))throw new Violation("invalid_device");
   db.jdbc.update("UPDATE medicuria_offline.devices SET status='REVOKED',revoked_by=?,revoke_reason=?,erase_requested_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),"Reassigned: "+r.reason().trim(),id);
   db.audit(a,cmd,"DEVICE",id,"REVOKE","ACTIVE","REVOKED",r.expectedVersion()+1,m());
   UUID nid=UUID.randomUUID();
   String code=newCode();
   int minutes=longest(r.sessionMinutes());
   db.jdbc.update("INSERT INTO medicuria_offline.devices(id,cell_id,facility_id,device_key,label,bound_user,status,session_expires_at,session_minutes,queue_limit,registered_by,replaces_device_id,version,enrollment_code_hash,enrollment_expires_at,enrollment_command_id) VALUES (?,?,?,?,?,?,'PENDING',?,?,?,?,?,1,?,?,?)",
    nid,a.cell(),a.facility(),r.newDeviceKey(),r.label().trim(),r.newUser(),ts(db.clock.instant().plus(Duration.ofMinutes(minutes))),minutes,r.queueLimit(),a.id(),id,codeHash(nid,code),ts(db.clock.instant().plus(ENROLL_TTL)),cmd);
   db.audit(a,cmd,"DEVICE",nid,"REGISTER",null,"PENDING",1,m());
   return new Reply(201,m("revoked",device(id),"replacement",withEnrollment(device(nid),code)));
  });
 }
 /** The revoked device's own user confirms local data was erased. This is the user's attestation, not hardware proof. */
 public Reply confirmErase(Actor a,UUID cmd,UUID id){
  a.require(Perm.SYNC_SUBMIT);
  return db.command(a,cmd,"DEVICE_ERASE|"+id,Map.of("id",id.toString()),()->{
   Map<String,Object> d=db.rows("SELECT status,version,bound_user,erase_requested_at,erase_confirmed_at FROM medicuria_offline.devices WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(!a.id().equals(d.get("boundUser")))throw new Violation("device_user_mismatch");
   if(!"REVOKED".equals(d.get("status"))||d.get("eraseRequestedAt")==null)throw new Violation("invalid_transition");
   if(d.get("eraseConfirmedAt")!=null)return new Reply(200,device(id));
   long v=((Number)d.get("version")).longValue();
   db.jdbc.update("UPDATE medicuria_offline.devices SET erase_confirmed_at=clock_timestamp(),erase_confirmed_by=?,version=version+1 WHERE id=?",a.id(),id);
   db.audit(a,cmd,"DEVICE",id,"ERASE_CONFIRMED","REVOKED","REVOKED",v+1,m());
   return new Reply(200,device(id));
  });
 }
 public List<Map<String,Object>> pendingErasures(Actor a){
  a.require(Perm.SYNC_READ);
  return db.scoped(a,()->db.rows(DEV+" WHERE d.erase_requested_at IS NOT NULL AND d.erase_confirmed_at IS NULL ORDER BY d.erase_requested_at, d.id"));
 }
 public List<Map<String,Object>> devices(Actor a){
  a.require(Perm.SYNC_READ);
  return db.scoped(a,()->db.rows(DEV+" ORDER BY d.created_at DESC, d.id"));
 }

 // ------------------------------------------------------------------ authoritative heads (B04) - published by the OWNING domain
 public Reply registerHead(Actor a,UUID cmd,HeadRequest r){
  a.require(Perm.HEAD_PUBLISH);req(r);
  if(!Domain.validKey(r.recordType())||r.recordKey()==null||r.recordKey().isBlank()||r.recordKey().length()>120||r.ownerRef()==null||r.headHash()==null||!HASH.matcher(r.headHash()).matches())
   throw new Violation("invalid_head");
  return db.command(a,cmd,"HEAD_REGISTER",r,()->{
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_offline.record_heads(id,cell_id,facility_id,record_type,record_key,owner_ref,ownership_epoch,head_version,head_hash,version) VALUES (?,?,?,?,?,?,1,1,?,1)",
    id,a.cell(),a.facility(),r.recordType(),r.recordKey(),r.ownerRef(),r.headHash());
   db.jdbc.update("INSERT INTO medicuria_offline.record_revisions(id,cell_id,facility_id,head_id,head_version,head_hash,changed_fields,source) VALUES (?,?,?,?,1,?,'{}','DOMAIN')",UUID.randomUUID(),a.cell(),a.facility(),id,r.headHash());
   db.audit(a,cmd,"HEAD",id,"REGISTER",null,"ACTIVE",1,m("type",r.recordType()));
   return new Reply(201,head(id));
  });
 }
 /**
  * Records that a patient file or other record changed in its own module, so offline work based on the older version is noticed. Refused while the
  * record is frozen for a move.
  */
 public Reply publishRevision(Actor a,UUID cmd,UUID id,RevisionRequest r){
  a.require(Perm.HEAD_PUBLISH);req(r);
  if(r.headHash()==null||!HASH.matcher(r.headHash()).matches()||r.changedFields()==null)throw new Violation("invalid_head");
  String fields=lit(r.changedFields());
  return db.command(a,cmd,"HEAD_REVISION|"+id,r,()->{
   Map<String,Object> h=lockHead(id);
   if(((Number)h.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(Boolean.TRUE.equals(h.get("frozen")))throw new Violation("record_frozen");
   long next=((Number)h.get("headVersion")).longValue()+1;
   db.jdbc.update("UPDATE medicuria_offline.record_heads SET head_version=?,head_hash=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",next,r.headHash(),id);
   db.jdbc.update("INSERT INTO medicuria_offline.record_revisions(id,cell_id,facility_id,head_id,head_version,head_hash,changed_fields,source) VALUES (?,?,?,?,?,?,?::text[],'DOMAIN')",UUID.randomUUID(),a.cell(),a.facility(),id,next,r.headHash(),fields);
   db.audit(a,cmd,"HEAD",id,"REVISION","ACTIVE","ACTIVE",r.expectedVersion()+1,m("headVersion",next));
   return new Reply(200,head(id));
  });
 }
 Map<String,Object> lockHead(UUID id){return db.rows("SELECT * FROM medicuria_offline.record_heads WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));}
 Map<String,Object> head(UUID id){return db.one("SELECT id,record_type,record_key,owner_ref,ownership_epoch,head_version,head_hash,frozen,version,updated_at FROM medicuria_offline.record_heads WHERE id=?",id);}
 /** The records known here with their current version and owner. */
 public Map<String,Object> heads(Actor a,int page,int size){
  a.require(Perm.SYNC_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_offline.record_heads",Long.class);
   return db.pageOf(db.rows("SELECT id,record_type,record_key,owner_ref,ownership_epoch,head_version,head_hash,frozen,version,updated_at FROM medicuria_offline.record_heads ORDER BY record_type,record_key LIMIT ? OFFSET ?",size,(long)page*size),page,size,total);
  });
 }

 // ------------------------------------------------------------------ the sync protocol (B03, B07)
 /** Bounded, authenticated, idempotent batch. Per-record outcomes; a retryable outcome stops the batch so order is preserved. */
 public Reply submitBatch(Actor a,UUID batchKey,BatchRequest b){
  a.require(Perm.SYNC_SUBMIT);req(b);
  if(b.deviceId()==null||b.commands()==null||b.commands().isEmpty()||b.commands().size()>MAX_BATCH)throw new Violation("invalid_batch");
  if(b.commands().stream().anyMatch(Objects::isNull))throw new Violation("malformed_command");   // a null element cannot be sequenced or answered per record
  return db.command(a,batchKey,"SYNC_BATCH|"+b.deviceId(),b,()->{
   Instant now=db.clock.instant();
   Map<String,Object> dev=db.rows("SELECT * FROM medicuria_offline.devices WHERE id=? FOR UPDATE",b.deviceId()).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(!a.id().equals(dev.get("boundUser")))throw new Violation("device_user_mismatch");
   if("REVOKED".equals(dev.get("status")))throw new Violation("device_revoked");
   if("PENDING".equals(dev.get("status")))throw new Violation("device_pending_verification");
   if(!Instant.parse((String)dev.get("sessionExpiresAt")).isAfter(now))throw new Violation("device_session_expired");
   long limit=((Number)dev.get("queueLimit")).longValue();
   long cursor=((Number)dev.get("lastSeq")).longValue();
   List<CommandIn> sorted=new ArrayList<>(b.commands());
   sorted.sort(Comparator.comparingLong(CommandIn::seq));
   List<Map<String,Object>> results=new ArrayList<>();
   boolean stopped=false;
   for(CommandIn c:sorted){
    if(stopped){results.add(res(c,"NOT_PROCESSED","batch_stopped",null,null));continue;}
    Map<String,Object> r=one(a,batchKey,b.deviceId(),c,now,limit);
    results.add(r);
    if("RETRY".equals(r.get("status")))stopped=true;
    else if(!"INVALID".equals(r.get("status"))&&!"REJECTED_UNSTORED".equals(r.get("status")))cursor=Math.max(cursor,c.seq());
   }
   db.jdbc.update("UPDATE medicuria_offline.devices SET last_seq=?,last_seen_at=clock_timestamp(),version=version+1 WHERE id=?",cursor,b.deviceId());
   return new Reply(200,m("deviceId",b.deviceId().toString(),"results",results,"cursor",cursor,"serverTime",now.toString()));
  });
 }
 Map<String,Object> res(CommandIn c,String status,String code,Long applied,UUID conflict){
  return m("commandId",c==null||c.commandId()==null?null:c.commandId().toString(),"seq",c==null?null:c.seq(),"status",status,"code",code,"appliedVersion",applied,"conflictId",conflict==null?null:conflict.toString());
 }
 /**
  * Judges one piece of offline work. The same work sent twice is answered from the first time. It is then accepted, merged, put aside as a conflict,
  * refused or expired. Accepted means waiting for the owning module, not saved there yet.
  */
 private Map<String,Object> one(Actor a,UUID batchKey,UUID deviceId,CommandIn c,Instant now,long queueLimit){
  if(c==null||c.commandId()==null||c.seq()<1||!Domain.validOp(c.operationType())||!Domain.validKey(c.recordType())||c.recordKey()==null||c.recordKey().isBlank()||c.recordKey().length()>120||
     c.baseVersion()<1||c.baseEpoch()<1||c.fields()==null||c.fields().size()>40||c.payload()==null||c.createdLocalAt()==null||c.expiresAt()==null||!c.expiresAt().isAfter(c.createdLocalAt()))
   return res(c,"INVALID","invalid_command",null,null);
  for(String f:c.fields())if(!FIELD.matcher(f).matches())return res(c,"INVALID","invalid_field",null,null);
  String payloadJson=db.encode(new TreeMap<>(c.payload()));
  if(payloadJson.length()>16000)return res(c,"INVALID","payload_too_large",null,null);
  String hash=Domain.sha256(c.operationType()+"|"+c.recordType()+"|"+c.recordKey()+"|"+c.baseVersion()+"|"+c.baseEpoch()+"|"+payloadJson);
  // duplicate / replay protection
  List<Map<String,Object>> known=db.rows("SELECT id,payload_hash,status,outcome_code,applied_version FROM medicuria_offline.commands WHERE device_id=? AND command_id=?",deviceId,c.commandId());
  if(!known.isEmpty()){
   Map<String,Object> k=known.getFirst();
   if(!hash.equals(String.valueOf(k.get("payloadHash")).trim()))return res(c,"REJECTED_UNSTORED","replay_mismatch",null,null);
   Map<String,Object> out=res(c,"DUPLICATE",(String)k.get("outcomeCode"),k.get("appliedVersion")==null?null:((Number)k.get("appliedVersion")).longValue(),null);
   out.put("originalStatus",k.get("status"));
   return out;
  }
  if(!db.rows("SELECT 1 AS x FROM medicuria_offline.commands WHERE device_id=? AND device_seq=?",deviceId,c.seq()).isEmpty())return res(c,"REJECTED_UNSTORED","sequence_reuse",null,null);
  long open=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_offline.commands WHERE device_id=? AND status='CONFLICT'",Long.class,deviceId);
  if(open>=queueLimit)return res(c,"RETRY","queue_full",null,null);

  List<Map<String,Object>> ct=db.rows("SELECT status,offline_allowed,requires_safety_gate,mergeable,max_queue_age_minutes FROM medicuria_offline.contracts WHERE operation_type=? AND record_type=?",c.operationType(),c.recordType());
  Contract contract=ct.isEmpty()?null:new Contract("APPROVED".equals(ct.getFirst().get("status")),(Boolean)ct.getFirst().get("offlineAllowed"),(Boolean)ct.getFirst().get("requiresSafetyGate"),
   (Boolean)ct.getFirst().get("mergeable"),((Number)ct.getFirst().get("maxQueueAgeMinutes")).intValue());
  List<Map<String,Object>> hd=db.rows("SELECT * FROM medicuria_offline.record_heads WHERE record_type=? AND record_key=? FOR UPDATE",c.recordType(),c.recordKey());
  Head head=hd.isEmpty()?null:new Head(((Number)hd.getFirst().get("ownershipEpoch")).longValue(),((Number)hd.getFirst().get("headVersion")).longValue(),(Boolean)hd.getFirst().get("frozen"));
  Set<String> changed=new TreeSet<>();
  if(head!=null)for(Map<String,Object> rv:db.rows("SELECT changed_fields FROM medicuria_offline.record_revisions WHERE head_id=? AND head_version>?",hd.getFirst().get("id"),c.baseVersion()))
   changed.addAll(castList(rv.get("changedFields")));
  Verdict v=Domain.evaluate(new Cmd(c.operationType(),c.baseVersion(),c.baseEpoch(),new TreeSet<>(c.fields()),c.createdLocalAt(),c.expiresAt()),contract,head,changed,now);
  if(v.kind()==Kind.RETRY)return res(c,"RETRY",v.code(),null,null);

  UUID rowId=UUID.randomUUID();
  String status=switch(v.kind()){case APPLY,MERGE->PENDING;case CONFLICT->"CONFLICT";case EXPIRED->"EXPIRED";default->"REJECTED";};
  // the head version is reserved so stale-base detection keeps working; it is NOT evidence that the owning domain has the change
  Long reserved=null;UUID headId=hd.isEmpty()?null:(UUID)hd.getFirst().get("id");
  if(v.kind()==Kind.APPLY||v.kind()==Kind.MERGE)reserved=head.version()+1;
  String outcomeCode=v.kind()==Kind.APPLY?"accepted_pending_domain":v.kind()==Kind.MERGE?"accepted_pending_domain_merged":v.code();
  db.jdbc.update("INSERT INTO medicuria_offline.commands(id,cell_id,facility_id,device_id,command_id,device_seq,operation_type,record_type,record_key,base_version,base_epoch,fields,payload,payload_hash,created_local_at,expires_at,author_id,status,outcome_code,accepted_version,version) "+
   "VALUES (?,?,?,?,?,?,?,?,?,?,?,?::text[],?::jsonb,?,?,?,?,?,?,?,1)",rowId,a.cell(),a.facility(),deviceId,c.commandId(),c.seq(),c.operationType(),c.recordType(),c.recordKey(),c.baseVersion(),c.baseEpoch(),
   lit(c.fields()),payloadJson,hash,ts(c.createdLocalAt()),ts(c.expiresAt()),a.id(),status,outcomeCode,reserved);
  UUID conflictId=null;
  if(reserved!=null){
   String nh=Domain.nextHash(String.valueOf(hd.getFirst().get("headHash")).trim(),hash);
   db.jdbc.update("UPDATE medicuria_offline.record_heads SET head_version=?,head_hash=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",reserved,nh,headId);
   db.jdbc.update("INSERT INTO medicuria_offline.record_revisions(id,cell_id,facility_id,head_id,head_version,head_hash,changed_fields,source) VALUES (?,?,?,?,?,?,?::text[],'OFFLINE')",UUID.randomUUID(),a.cell(),a.facility(),headId,reserved,nh,lit(c.fields()));
  }else if(v.kind()==Kind.CONFLICT){
   conflictId=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_offline.conflicts(id,cell_id,facility_id,command_row,head_id,kind,local_base_version,local_payload_hash,authoritative_version,authoritative_hash,authoritative_epoch,differing_fields,status,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?::text[],'OPEN',1)",conflictId,a.cell(),a.facility(),rowId,headId,v.conflictKind(),c.baseVersion(),hash,head.version(),String.valueOf(hd.getFirst().get("headHash")).trim(),head.epoch(),lit(v.differing()));
   db.audit(a,batchKey,"CONFLICT",conflictId,"DETECT",null,"OPEN",1,m("kind",v.conflictKind()));
  }else{
   recon(a,rowId,null,headId==null?noHead(a,c):headId,v.kind()==Kind.EXPIRED?"EXPIRED":"REJECTED",null,m("code",v.code(),"commandId",c.commandId().toString()),head==null?0:head.version(),head==null?0:head.epoch());
  }
  db.audit(a,batchKey,"COMMAND",rowId,v.kind()==Kind.CONFLICT?"CONFLICT":status,null,status,1,m("code",outcomeCode));
  return res(c,status,outcomeCode,null,conflictId);
 }
 /** A command for an unknown record still needs a history subject: a sentinel head is NOT invented; history stores it against a deterministic placeholder id. */
 private UUID noHead(Actor a,CommandIn c){return UUID.nameUUIDFromBytes(("unknown|"+c.recordType()+"|"+c.recordKey()).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 @SuppressWarnings("unchecked") static List<String> castList(Object o){return o==null?List.of():(List<String>)o;}

 /** Writes down how one piece of offline work ended, and who looked at it. */
 void recon(Actor a,UUID cmdRow,UUID transfer,UUID headId,String outcome,UUID reviewer,Map<String,Object> evidence,long finalVersion,long finalEpoch){
  db.jdbc.update("INSERT INTO medicuria_offline.reconciliations(id,cell_id,facility_id,command_row,transfer_id,head_id,outcome,reviewer,evidence,final_version,final_epoch) VALUES (?,?,?,?,?,?,?,?,?::jsonb,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),cmdRow,transfer,headId,outcome,reviewer,db.encode(new TreeMap<>(evidence)),finalVersion,finalEpoch);
 }

 public Map<String,Object> cursor(Actor a,UUID deviceId){
  a.require(Perm.SYNC_READ);
  return db.scoped(a,()->{Map<String,Object> d=db.one(DEV+" WHERE d.id=?",deviceId);return m("deviceId",deviceId.toString(),"cursor",d.get("lastSeq"),"status",d.get("status"));});
 }


 // ------------------------------------------------------------------ sync receipts (interrupted-upload recovery)
 /** Re-reads the committed receipt of a batch this actor submitted. Lets a device whose response was lost learn the outcome without resubmitting. */
 public Map<String,Object> batchReceipt(Actor a,UUID batchKey){
  a.require(Perm.SYNC_SUBMIT);
  if(batchKey==null)throw new Violation("idempotency_key_required");
  return db.scoped(a,()->{
   List<Map<String,Object>> r=db.rows("SELECT response FROM medicuria_offline.command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND http_status IS NOT NULL",
    a.cell(),a.facility(),a.id(),batchKey);
   if(r.isEmpty()||!(r.get(0).get("response") instanceof Map<?,?> resp)||!resp.containsKey("results"))throw new Violation("not_found");
   return m("batchKey",batchKey.toString(),"receipt",resp);
  });
 }

 // ------------------------------------------------------------------ domain confirmation
 /**
  * The owning domain states what actually happened to an accepted command. Only this path produces APPLIED. On a domain refusal the reserved head
  * version cannot be undone (versions are monotonic), so a compensating revision is published and later commands on the affected fields conflict.
  */
 public Reply confirmDomain(Actor a,UUID cmd,UUID id,DomainConfirmation r){
  a.require(Perm.DOMAIN_CONFIRM);req(r);
  if(!Set.of("APPLIED","REJECTED").contains(String.valueOf(r.outcome()))||r.ownerDomain()==null||r.ownerDomain().isBlank())throw new Violation("invalid_confirmation");
  if(r.domainRef()==null||r.domainRef().isBlank()||r.domainRef().length()>160)throw new Violation("evidence_required");
  boolean applied="APPLIED".equals(r.outcome());
  if(!applied&&(r.reasonCode()==null||r.reasonCode().isBlank()||r.reasonCode().length()>64))throw new Violation("reason_required");
  return db.command(a,cmd,"DOMAIN_CONFIRM|"+id,r,()->{
   Map<String,Object> c=db.rows("SELECT * FROM medicuria_offline.commands WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(((Number)c.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!PENDING.equals(c.get("status")))throw new Violation("invalid_transition");
   if(FacilitySettings.needsAnother(a,c,"authorId"))throw new Violation("confirmer_must_be_independent");
   Map<String,Object> k=db.rows("SELECT owner_domain FROM medicuria_offline.contracts WHERE operation_type=? AND record_type=?",c.get("operationType"),c.get("recordType")).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(!r.ownerDomain().trim().equals(k.get("ownerDomain")))throw new Violation("domain_mismatch");
   Map<String,Object> h=db.rows("SELECT * FROM medicuria_offline.record_heads WHERE record_type=? AND record_key=? FOR UPDATE",c.get("recordType"),c.get("recordKey")).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   UUID headId=(UUID)h.get("id");
   long accepted=((Number)c.get("acceptedVersion")).longValue(),epoch=((Number)h.get("ownershipEpoch")).longValue();
   Map<String,Object> evidence=m("domain",r.ownerDomain().trim(),"domainRef",r.domainRef().trim(),"commandId",String.valueOf(c.get("commandId")));
   String to,code,outcome;long finalVersion;
   if(applied){
    boolean merged="accepted_pending_domain_merged".equals(c.get("outcomeCode"));
    to="APPLIED";code=merged?"applied_merged":"applied";outcome=merged?"APPLIED_MERGED":"APPLIED";finalVersion=accepted;
    db.jdbc.update("UPDATE medicuria_offline.commands SET status='APPLIED',outcome_code=?,applied_version=?,domain_ref=?,domain_confirmed_by=?,domain_confirmed_at=clock_timestamp(),version=version+1 WHERE id=?",code,accepted,r.domainRef().trim(),a.id(),id);
   }else{
    if(Boolean.TRUE.equals(h.get("frozen")))throw new Violation("record_frozen");     // a compensating revision must not move a record being transferred
    to="REJECTED";code="domain_rejected";outcome="REJECTED";finalVersion=((Number)h.get("headVersion")).longValue()+1;
    evidence.put("reasonCode",r.reasonCode().trim());
    String nh=Domain.nextHash(String.valueOf(h.get("headHash")).trim(),"domain_rejected:"+String.valueOf(c.get("payloadHash")).trim());
    db.jdbc.update("UPDATE medicuria_offline.record_heads SET head_version=?,head_hash=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",finalVersion,nh,headId);
    db.jdbc.update("INSERT INTO medicuria_offline.record_revisions(id,cell_id,facility_id,head_id,head_version,head_hash,changed_fields,source) VALUES (?,?,?,?,?,?,?::text[],'DOMAIN')",UUID.randomUUID(),a.cell(),a.facility(),headId,finalVersion,nh,lit(castList(c.get("fields"))));
    db.jdbc.update("UPDATE medicuria_offline.commands SET status='REJECTED',outcome_code=?,domain_ref=?,domain_confirmed_by=?,domain_confirmed_at=clock_timestamp(),version=version+1 WHERE id=?",code,r.domainRef().trim(),a.id(),id);
   }
   recon(a,id,null,headId,outcome,a.id(),evidence,finalVersion,epoch);
   db.audit(a,cmd,"COMMAND",id,applied?"DOMAIN_CONFIRM":"DOMAIN_REJECT",PENDING,to,r.expectedVersion()+1,m("code",code));
   return new Reply(200,db.one(CMD+" WHERE c.id=?",id));
  });
 }

 // ------------------------------------------------------------------ queue views (S02)
 static final String CMD="SELECT c.id,c.device_id,d.label AS device_label,c.command_id AS client_command_id,c.device_seq,c.operation_type,c.record_type,c.record_key,c.base_version,c.base_epoch,c.fields,c.payload_hash,"+
  "c.created_local_at,c.expires_at,c.received_at,c.author_id,c.status,c.outcome_code,c.accepted_version,c.applied_version,c.domain_ref,c.domain_confirmed_by,c.domain_confirmed_at,c.version FROM medicuria_offline.commands c JOIN medicuria_offline.devices d ON d.id=c.device_id";
 /** The offline work received, by status and device, newest first. */
 public Map<String,Object> commands(Actor a,String status,UUID deviceId,int page,int size){
  a.require(Perm.SYNC_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(status!=null&&!Set.of(PENDING,"APPLIED","CONFLICT","REJECTED","EXPIRED","RESOLVED").contains(status))throw new Violation("invalid_status");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(status!=null){w.append(" AND c.status=?");args.add(status);}
   if(deviceId!=null){w.append(" AND c.device_id=?");args.add(deviceId);}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_offline.commands c"+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows(CMD+w+" ORDER BY c.received_at DESC,c.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 public Map<String,Object> command(Actor a,UUID id){
  a.require(Perm.SYNC_READ);
  return db.scoped(a,()->{
   Map<String,Object> r=new LinkedHashMap<>(db.one(CMD+" WHERE c.id=?",id));
   r.put("payload",db.one("SELECT payload FROM medicuria_offline.commands WHERE id=?",id).get("payload"));
   return r;
  });
 }
 /** The devices, open conflicts, frozen records and open moves, for the overview. */
 public Map<String,Object> status(Actor a){
  a.require(Perm.SYNC_READ);
  return db.scoped(a,()->{
   Instant now=db.clock.instant();
   List<Map<String,Object>> devs=new ArrayList<>();long staleMinutes=FacilitySettings.number(FacilitySettings.current(db),"device_stale_minutes");
   for(Map<String,Object> d:db.rows(DEV+" ORDER BY d.created_at DESC")){
    Map<String,Object> x=new LinkedHashMap<>(d);
    Object seen=d.get("lastSeenAt");
    x.put("stale",seen==null||Instant.parse((String)seen).plus(Duration.ofMinutes(staleMinutes)).isBefore(now));
    x.put("sessionExpired",!Instant.parse((String)d.get("sessionExpiresAt")).isAfter(now));
    devs.add(x);
   }
   return m("devices",devs,"openConflicts",db.jdbc.queryForObject("SELECT count(*) FROM medicuria_offline.conflicts WHERE status='OPEN'",Long.class),
    "frozenRecords",db.jdbc.queryForObject("SELECT count(*) FROM medicuria_offline.record_heads WHERE frozen",Long.class),
    "openTransfers",db.jdbc.queryForObject("SELECT count(*) FROM medicuria_offline.ownership_transfers WHERE status IN ('PROPOSED','FROZEN','FENCED','APPROVED')",Long.class),
    "serverTime",now.toString());
  });
 }

 // ------------------------------------------------------------------ conflicts (B05, B06)
 static final String CONF="SELECT x.id,x.kind,x.status,x.local_base_version,x.local_payload_hash,x.authoritative_version,x.authoritative_hash,x.authoritative_epoch,x.differing_fields,x.resolution,x.reason_code,x.reason_note,"+
  "x.resolved_by,x.resolved_at,x.resulting_version,x.version,x.created_at,c.operation_type,c.record_type,c.record_key,c.author_id,c.command_id AS client_command_id,h.id AS head_id,h.head_version AS current_head_version,h.ownership_epoch AS current_epoch,h.owner_ref "+
  "FROM medicuria_offline.conflicts x JOIN medicuria_offline.commands c ON c.id=x.command_row JOIN medicuria_offline.record_heads h ON h.id=x.head_id";
 /** The conflicts, by status, newest first. */
 public Map<String,Object> conflicts(Actor a,String status,int page,int size){
  a.require(Perm.SYNC_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(status!=null&&!Set.of("OPEN","RESOLVED").contains(status))throw new Violation("invalid_status");
  return db.scoped(a,()->{
   String w=status==null?"":" WHERE x.status=?";Object[] base=status==null?new Object[0]:new Object[]{status};
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_offline.conflicts x"+w,Long.class,base);
   Object[] args=Arrays.copyOf(base,base.length+2);args[base.length]=size;args[base.length+1]=(long)page*size;
   return db.pageOf(db.rows(CONF+w+" ORDER BY x.created_at DESC,x.id LIMIT ? OFFSET ?",args),page,size,total);
  });
 }
 public Map<String,Object> conflict(Actor a,UUID id){
  a.require(Perm.SYNC_READ);
  return db.scoped(a,()->{
   Map<String,Object> r=new LinkedHashMap<>(db.one(CONF+" WHERE x.id=?",id));
   r.put("localPayload",db.one("SELECT c.payload FROM medicuria_offline.commands c JOIN medicuria_offline.conflicts x ON x.command_row=c.id WHERE x.id=?",id).get("payload"));
   return r;
  });
 }
 /** Reviewed, authorized, reasoned and immutable. The local source version is retained either way. */
 public Reply resolve(Actor a,UUID cmd,UUID id,Resolution r){
  a.require(Perm.CONFLICT_RESOLVE);req(r);
  if(!Set.of("ACCEPT_LOCAL","KEEP_AUTHORITATIVE").contains(r.resolution()))throw new Violation("invalid_resolution");
  if(r.reasonCode()==null)throw new Violation("reason_required");
  if("OTHER".equals(r.reasonCode())&&(r.note()==null||r.note().trim().length()<5))throw new Violation("reason_required");
  if(r.note()!=null&&r.note().length()>500)throw new Violation("invalid_resolution");
  return db.command(a,cmd,"CONFLICT_RESOLVE|"+id,r,()->{
   Map<String,Object> x=db.rows("SELECT x.*,c.author_id,c.single_person_allowed,c.payload_hash,c.fields FROM medicuria_offline.conflicts x JOIN medicuria_offline.commands c ON c.id=x.command_row WHERE x.id=? FOR UPDATE OF x",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"OPEN".equals(x.get("status")))throw new Violation("invalid_transition");
   if(!SettingSpec.codesOf(FacilitySettings.current(db).get("conflict_reasons")).contains(r.reasonCode()))throw new Violation("reason_required");
   if(FacilitySettings.needsAnother(a,x,"authorId"))throw new Violation("resolver_must_be_independent");
   SecondJobs.require(db,a);
   UUID headId=(UUID)x.get("headId");
   Map<String,Object> h=lockHead(headId);
   long headV=((Number)h.get("headVersion")).longValue(),epoch=((Number)h.get("ownershipEpoch")).longValue();
   UUID cmdRow=(UUID)x.get("commandRow");
   Long result=null;String outcome;
   if("ACCEPT_LOCAL".equals(r.resolution())){
    if(Boolean.TRUE.equals(h.get("frozen")))throw new Violation("record_frozen");
    if(epoch!=((Number)x.get("authoritativeEpoch")).longValue())throw new Violation("epoch_changed");   // ownership moved: re-detect, never apply across epochs
    if(headV!=r.expectedHeadVersion())throw new Violation("head_moved");                                   // the reviewer must have seen the current authoritative version
    result=headV+1;
    String nh=Domain.nextHash(String.valueOf(h.get("headHash")).trim(),String.valueOf(x.get("payloadHash")).trim());
    db.jdbc.update("UPDATE medicuria_offline.record_heads SET head_version=?,head_hash=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",result,nh,headId);
    db.jdbc.update("INSERT INTO medicuria_offline.record_revisions(id,cell_id,facility_id,head_id,head_version,head_hash,changed_fields,source) VALUES (?,?,?,?,?,?,?::text[],'RESOLUTION')",
     UUID.randomUUID(),a.cell(),a.facility(),headId,result,nh,lit(castList(x.get("fields"))));
    outcome="RESOLVED_LOCAL";
   }else outcome="RESOLVED_AUTHORITATIVE";
   db.jdbc.update("UPDATE medicuria_offline.conflicts SET status='RESOLVED',resolution=?,reason_code=?,reason_note=?,resolved_by=?,resolved_at=clock_timestamp(),resulting_version=?,version=version+1 WHERE id=?",
    r.resolution(),r.reasonCode(),r.note()==null?null:r.note().trim(),a.id(),result,id);
   db.jdbc.update("UPDATE medicuria_offline.commands SET status='RESOLVED',outcome_code=?,applied_version=?,version=version+1 WHERE id=?",outcome.toLowerCase(),result,cmdRow);
   recon(a,cmdRow,null,headId,outcome,a.id(),m("reason",r.reasonCode(),"conflictId",id.toString()),result==null?headV:result,epoch);
   db.audit(a,cmd,"CONFLICT",id,"RESOLVE","OPEN","RESOLVED",r.expectedVersion()+1,m("resolution",r.resolution(),"reason",r.reasonCode()));
   return new Reply(200,conflict(a,id,true));
  });
 }
 Map<String,Object> conflict(Actor a,UUID id,boolean inTx){return db.one(CONF+" WHERE x.id=?",id);}

 // ------------------------------------------------------------------ history (S05)
 public Map<String,Object> history(Actor a,String outcome,int page,int size){
  a.require(Perm.HISTORY_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   String w=outcome==null?"":" WHERE r.outcome=?";Object[] base=outcome==null?new Object[0]:new Object[]{outcome};
   String f=" FROM medicuria_offline.reconciliations r LEFT JOIN medicuria_offline.record_heads h ON h.id=r.head_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,base);
   Object[] args=Arrays.copyOf(base,base.length+2);args[base.length]=size;args[base.length+1]=(long)page*size;
   return db.pageOf(db.rows("SELECT r.id,r.command_row,r.transfer_id,r.outcome,r.reviewer,r.evidence,r.final_version,r.final_epoch,r.occurred_at,h.record_type,h.record_key"+f+w+" ORDER BY r.occurred_at DESC,r.id LIMIT ? OFFSET ?",args),page,size,total);
  });
 }
}
