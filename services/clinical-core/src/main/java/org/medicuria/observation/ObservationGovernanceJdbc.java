package org.medicuria.observation;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.observation.api.ObservationCorrectionQueue;
import java.util.function.UnaryOperator;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M06 observation governance on PostgreSQL (V050 + R050): versioned reference-range / plausibility / critical / staleness policies with
 * reviewed activation (the reviewer differs from the proposer when the hospital rule observation.policy_second_person is on, V1220; a new activation retires the previous active version in the
 * same transaction), and the quarantine store for untrusted measurements (resolved by a different person; the value is held only as an
 * envelope-sealed payload). There are NO built-in thresholds and no seeded rows. Every command is idempotent by command id and writes an
 * outbox event in the same transaction. Tenant, facility and actor come from the trusted context bound to the connection, never from arguments.
 */
public final class ObservationGovernanceJdbc implements PolicySource, QuarantineSink {
 /** A RELEASED quarantine whose reviewed payload may be re-entered once: the ORIGINAL command id, operation and the exact sealed inputs. */
 public record Reentry(UUID quarantineId,UUID commandId,UUID patient,UUID encounter,String operation,Map<String,String> inputs){}
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record PolicyProposal(PolicyKind kind,String code,String unit,BigDecimal lower,BigDecimal upper,Integer maxAgeSeconds,
                              Integer maxFutureSkewSeconds,String sourceRef,String populationNote,Integer fromMonths,Integer toMonths){
  /** For every age. */
  public PolicyProposal(PolicyKind kind,String code,String unit,BigDecimal lower,BigDecimal upper,Integer maxAgeSeconds,Integer maxFutureSkewSeconds,String sourceRef,String populationNote){
   this(kind,code,unit,lower,upper,maxAgeSeconds,maxFutureSkewSeconds,sourceRef,populationNote,null,null);
  }
 }
 public record Policy(UUID policyId,PolicyKind kind,String code,String unit,int version,BigDecimal lower,BigDecimal upper,Integer maxAgeSeconds,
                      Integer maxFutureSkewSeconds,String sourceRef,String status,UUID proposedBy,UUID reviewedBy,Integer fromMonths,Integer toMonths){}
 public record Result(UUID id,boolean replayed){}
 public record QuarantineRow(UUID quarantineId,UUID patient,UUID encounter,String operation,String code,String unit,String reason,String status,Instant at){}
 public record QuarantinePage(List<QuarantineRow> rows,UUID nextCursor){}
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private final BedOccupancyJdbc.Connections connections;
 private final UnaryOperator<byte[]> seal;
 private final UnaryOperator<byte[]> open;
 /** @param seal envelope-seals the clear payload bytes (production: LongitudinalEnvelopeCrypto with the tenant key); null disables quarantine writes */
 public ObservationGovernanceJdbc(BedOccupancyJdbc.Connections connections,UnaryOperator<byte[]> seal){this(connections,seal,null);}
 /** @param open the inverse of seal (throws on a wrong key or tampered payload); null disables re-entry, which then refuses with seal_unavailable */
 public ObservationGovernanceJdbc(BedOccupancyJdbc.Connections connections,UnaryOperator<byte[]> seal,UnaryOperator<byte[]> open){
  this.connections=Objects.requireNonNull(connections);this.seal=seal;this.open=open;
 }

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(RuntimeException r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused(map(e));}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();String m=String.valueOf(e.getMessage());
  if(state.equals("23505")){
   if(m.contains("observation_policy_one_proposed"))return "proposal_pending";
   if(m.contains("observation_policy_one_active"))return "active_exists";
   return "conflict";
  }
  return switch(state){case "42501"->"forbidden";case "23514","23503","23502"->"constraint_violation";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);
   for(int i=0;i<binds.length;i++){Object b=binds[i];if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,b);}
   return s.executeUpdate();
  }
 }
 private void outbox(Connection c,TrustedAccessContext a,String aggregateType,UUID id,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,1,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),aggregateType,id,type,correlation);
 }

 // ------------------------------------------------------------------ policy ------------------------------------------------------------
 private static final String POLICY_AUTHORITY="medicuria:m06/observation-policy";
 /** Event and audit row of one step of a policy, in its transaction, under one id: it leads from the audit row to the policy, whose versions keep values and note. */
 private void policyChanged(Connection c,TrustedAccessContext a,UUID policyId,String step,UUID command) throws SQLException {
  outbox(c,a,"observation_policy",policyId,"observation_policy."+step,command);
  org.medicuria.safety.SafetyAudit.record(c,a,null,"M06","observation_policy."+step,command,POLICY_AUTHORITY,"OK",null);
 }
 private static void validate(PolicyProposal p){
  if(p==null||p.kind()==null||p.code()==null||p.code().isBlank()||p.code().length()>128||!p.code().equals(p.code().strip())
     ||p.unit()==null||p.unit().isBlank()||p.unit().length()>64||!p.unit().equals(p.unit().strip())
     ||p.sourceRef()==null||p.sourceRef().strip().length()<3||p.sourceRef().length()>300
     ||(p.populationNote()!=null&&(p.populationNote().isBlank()||p.populationNote().length()>200)))throw new Refused("invalid_policy");
  // An age span (V1237) is for critical limits only: both ends, in months of life.
  if((p.fromMonths()==null)!=(p.toMonths()==null)||p.fromMonths()!=null&&(p.kind()!=PolicyKind.CRITICAL||p.fromMonths()<0||p.toMonths()<=p.fromMonths()||p.toMonths()>1800))throw new Refused("invalid_policy");
  if(StandardVitalLimits.named(p.sourceRef().strip())&&!StandardVitalLimits.holds(p))throw new Refused("invalid_policy");
  boolean staleness=p.kind()==PolicyKind.STALENESS;
  if(staleness){
   if(p.lower()!=null||p.upper()!=null||p.maxAgeSeconds()==null||p.maxFutureSkewSeconds()==null||p.maxAgeSeconds()<=0||p.maxFutureSkewSeconds()<0)throw new Refused("invalid_policy");
  }else{
   if(p.maxAgeSeconds()!=null||p.maxFutureSkewSeconds()!=null||(p.lower()==null&&p.upper()==null))throw new Refused("invalid_policy");
   if(p.lower()!=null&&p.upper()!=null&&p.lower().compareTo(p.upper())>0)throw new Refused("invalid_policy");
  }
 }
 /** Proposes the next version of a policy for a code/unit. It has no effect until it is activated. */
 public Result propose(TrustedAccessContext a,UUID command,PolicyProposal p,Instant now){
  need(a,"observation:policy_propose");validate(p);
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT policy_id,policy_kind,observation_code,unit,source_ref FROM observation_policy_versions WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){
     if(r.next()){
      if(!p.kind().name().equals(r.getString(2))||!p.code().equals(r.getString(3))||!p.unit().equals(r.getString(4))||!p.sourceRef().strip().equals(r.getString(5)))throw new Refused("command_id_reused");
      return new Result(r.getObject(1,UUID.class),true);
     }
    }
   }
   int version;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(MAX(version),0)+1 FROM observation_policy_versions WHERE policy_kind=? AND observation_code=? AND unit=?")){
    s.setQueryTimeout(5);s.setString(1,p.kind().name());s.setString(2,p.code());s.setString(3,p.unit());
    try(ResultSet r=s.executeQuery()){r.next();version=r.getInt(1);}
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO observation_policy_versions (tenant_id,facility_id,policy_id,command_id,policy_kind,observation_code,unit,version,lower_bound,upper_bound,max_age_seconds,max_future_skew_seconds,source_ref,population_note,status,proposed_by,proposed_at,age_from_months,age_to_months) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PROPOSED',?,?,?::int,?::int)",
    a.tenantId(),a.facilityId(),id,command,p.kind().name(),p.code(),p.unit(),version,p.lower(),p.upper(),p.maxAgeSeconds(),p.maxFutureSkewSeconds(),p.sourceRef().strip(),
    p.populationNote()==null?null:p.populationNote().strip(),a.actorId(),now,p.fromMonths(),p.toMonths());
   policyChanged(c,a,id,"proposed",command);
   return new Result(id,false);
  });
 }
 /** A published value nobody of the hospital typed has a rule of its own (V1671); the trigger on the table reads the same one. */
 private static WorkflowRule secondPerson(String sourceRef){return StandardVitalLimits.named(sourceRef)?WorkflowRule.OBSERVATION_STANDARD_LIMIT_SECOND_PERSON:WorkflowRule.OBSERVATION_POLICY_SECOND_PERSON;}
 /** The status of a policy version; fills in who proposed it and what it is about (kind, code, unit, source). */
 private String statusOf(Connection c,UUID policyId,UUID[] proposerOut,String[] keyOut) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT status,proposed_by,policy_kind,observation_code,unit,source_ref FROM observation_policy_versions WHERE policy_id=?")){
   s.setQueryTimeout(5);s.setObject(1,policyId);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("not_found");
    proposerOut[0]=r.getObject(2,UUID.class);keyOut[0]=r.getString(3);keyOut[1]=r.getString(4);keyOut[2]=r.getString(5);keyOut[3]=r.getString(6);
    return r.getString(1);
   }
  }
 }
 /** The reviewer must hold the review capability and, when the hospital rule asks for it (V1220), differ from the proposer. Approval retires the previous ACTIVE version atomically. */
 public void activate(TrustedAccessContext reviewer,UUID policyId,String note,Instant now){
  need(reviewer,"observation:policy_review");
  tx(c->{
   UUID[] proposer=new UUID[1];String[] key=new String[4];
   if(!"PROPOSED".equals(statusOf(c,policyId,proposer,key)))throw new Refused("policy_not_pending");
   if(proposer[0].equals(reviewer.actorId())&&WorkflowRules.on(c,reviewer,secondPerson(key[3])))throw new Refused("maker_checker");
   exec(c,"UPDATE observation_policy_versions SET status='RETIRED',retired_by=?,retired_at=? WHERE status='ACTIVE' AND policy_kind=? AND observation_code=? AND unit=? "
     +"AND EXISTS (SELECT 1 FROM observation_policy_versions n WHERE n.policy_id=? AND n.age_from_months IS NOT DISTINCT FROM observation_policy_versions.age_from_months AND n.age_to_months IS NOT DISTINCT FROM observation_policy_versions.age_to_months)",
    reviewer.actorId(),now,key[0],key[1],key[2],policyId);
   if(exec(c,"UPDATE observation_policy_versions SET status='ACTIVE',reviewed_by=?,reviewed_at=?,review_note=? WHERE policy_id=? AND status='PROPOSED'",
      reviewer.actorId(),now,note==null||note.isBlank()?null:note.strip(),policyId)!=1)throw new Refused("policy_not_pending");
   policyChanged(c,reviewer,policyId,"activated",UUID.randomUUID());
   return null;
  });
 }
 /** Rejects a proposed policy with a note. Needs observation:policy_review; not the proposer when the hospital asks for a second person. */
 public void reject(TrustedAccessContext reviewer,UUID policyId,String note,Instant now){
  need(reviewer,"observation:policy_review");
  if(note==null||note.isBlank()||note.length()>300)throw new Refused("review_note_required");
  tx(c->{
   UUID[] proposer=new UUID[1];String[] key=new String[4];
   if(!"PROPOSED".equals(statusOf(c,policyId,proposer,key)))throw new Refused("policy_not_pending");
   if(proposer[0].equals(reviewer.actorId())&&WorkflowRules.on(c,reviewer,secondPerson(key[3])))throw new Refused("maker_checker");
   if(exec(c,"UPDATE observation_policy_versions SET status='REJECTED',reviewed_by=?,reviewed_at=?,review_note=? WHERE policy_id=? AND status='PROPOSED'",
      reviewer.actorId(),now,note.strip(),policyId)!=1)throw new Refused("policy_not_pending");
   policyChanged(c,reviewer,policyId,"rejected",UUID.randomUUID());
   return null;
  });
 }
 /** Withdraws an ACTIVE policy without a replacement (evaluation of that kind then stops for the code/unit; nothing is substituted). */
 public void retire(TrustedAccessContext a,UUID policyId,Instant now){
  need(a,"observation:policy_review");
  tx(c->{
   if(exec(c,"UPDATE observation_policy_versions SET status='RETIRED',retired_by=?,retired_at=? WHERE policy_id=? AND status='ACTIVE'",a.actorId(),now,policyId)!=1)throw new Refused("policy_not_active");
   policyChanged(c,a,policyId,"retired",UUID.randomUUID());
   return null;
  });
 }
 private static Policy policy(ResultSet r) throws SQLException {
  return new Policy(r.getObject(1,UUID.class),PolicyKind.valueOf(r.getString(2)),r.getString(3),r.getString(4),r.getInt(5),r.getBigDecimal(6),r.getBigDecimal(7),
   (Integer)r.getObject(8),(Integer)r.getObject(9),r.getString(10),r.getString(11),r.getObject(12,UUID.class),r.getObject(13,UUID.class),(Integer)r.getObject(14),(Integer)r.getObject(15));
 }
 /** Full version history for a code (every status), newest version first. */
 public List<Policy> history(TrustedAccessContext a,String code){
  need(a,"observation:policy_read");
  return tx(c->{
   List<Policy> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT policy_id,policy_kind,observation_code,unit,version,lower_bound,upper_bound,max_age_seconds,max_future_skew_seconds,source_ref,status,proposed_by,reviewed_by,age_from_months,age_to_months FROM observation_policy_versions WHERE observation_code=? ORDER BY policy_kind,unit,version DESC LIMIT 200")){
    s.setQueryTimeout(5);s.setString(1,code);
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(policy(r));}
   }
   return out;
  });
 }
 /** The proposals of every code that wait for a decision, oldest first, so the reviewer does not have to know their codes. */
 public List<Policy> waiting(TrustedAccessContext a){
  need(a,"observation:policy_read");
  return tx(c->{
   List<Policy> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT policy_id,policy_kind,observation_code,unit,version,lower_bound,upper_bound,max_age_seconds,max_future_skew_seconds,source_ref,status,proposed_by,reviewed_by,age_from_months,age_to_months FROM observation_policy_versions WHERE tenant_id=? AND facility_id=? AND status='PROPOSED' ORDER BY proposed_at,policy_id LIMIT 200")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(policy(r));}
   }
   return out;
  });
 }
 /** One critical limit in force; a bound that is not set is null. */
 public record CriticalLimit(String code,String unit,BigDecimal lower,BigDecimal upper,Integer fromMonths,Integer toMonths){}
 /** The hospital's critical limits in force, for the screens where readings are signed. Empty: the hospital entered none. */
 public List<CriticalLimit> criticalLimits(TrustedAccessContext a){
  need(a,"observation.read");
  return tx(c->{
   List<CriticalLimit> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT observation_code,unit,lower_bound,upper_bound,age_from_months,age_to_months FROM observation_policy_versions WHERE tenant_id=? AND facility_id=? AND policy_kind='CRITICAL' AND status='ACTIVE' ORDER BY observation_code,unit LIMIT 200")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(new CriticalLimit(r.getString(1),r.getString(2),r.getBigDecimal(3),r.getBigDecimal(4),(Integer)r.getObject(5),(Integer)r.getObject(6)));}
   }
   return out;
  });
 }
 /** The published limits the hospital may still take over, with their sources. They judge nothing until they are sent and approved. */
 public StandardVitalLimits.Offer standardLimits(TrustedAccessContext a){
  need(a,"observation:policy_read");
  return tx(c->StandardVitalLimits.offer(c,a.tenantId(),a.facilityId()));
 }
 /** PolicySource: ACTIVE reviewed policies only. A critical limit is matched to a reading by the rule triage uses ({@link org.medicuria.observation.api.CriticalLimits#judges}); the other kinds by their exact code. Any database failure surfaces as SourceUnavailableException so the guard fails closed. */
 @Override public List<ActivePolicy> active(UUID tenant,UUID facility,String code,String unit){
  try{
   return tx(c->{
    List<ActivePolicy> out=new ArrayList<>();
    try(PreparedStatement s=c.prepareStatement("SELECT policy_id,policy_kind,observation_code,unit,version,lower_bound,upper_bound,max_age_seconds,max_future_skew_seconds FROM observation_policy_versions WHERE tenant_id=? AND facility_id=? AND (observation_code=? OR policy_kind='CRITICAL') AND unit=? AND status='ACTIVE' ORDER BY observation_code=? DESC,observation_code")){
      s.setQueryTimeout(5);s.setObject(1,tenant);s.setObject(2,facility);s.setString(3,code);s.setString(4,unit);s.setString(5,code);
      try(ResultSet r=s.executeQuery()){while(r.next())if(org.medicuria.observation.api.CriticalLimits.judges(r.getString(3),r.getString(4),code,unit))out.add(new ActivePolicy(r.getObject(1,UUID.class),PolicyKind.valueOf(r.getString(2)),r.getString(3),r.getString(4),r.getInt(5),
        r.getBigDecimal(6),r.getBigDecimal(7),(Integer)r.getObject(8),(Integer)r.getObject(9)));}
    }
    return out;
   });
  }catch(Refused e){throw new SourceUnavailableException("policy store");}
 }

 /** As above, for one patient: of the critical limits only those of the patient's age ({@link org.medicuria.observation.api.CriticalLimits#forAge}). */
 @Override public List<ActivePolicy> active(UUID tenant,UUID facility,UUID patient,String code,String unit){
  var all=active(tenant,facility,code,unit);
  if(patient==null||all.stream().noneMatch(p->p.kind()==PolicyKind.CRITICAL))return all;
  try{
   Set<UUID> mine=tx(c->{var ids=new HashSet<UUID>();for(var l:org.medicuria.observation.api.CriticalLimits.of(c,patient,java.time.LocalDate.now()))ids.add(l.policyId());return ids;});
   return all.stream().filter(p->p.kind()!=PolicyKind.CRITICAL||mine.contains(p.policyId())).toList();
  }catch(Refused e){throw new SourceUnavailableException("policy store");}
 }

 // --------------------------------------------------------------- quarantine -------------------------------------------------------------
 /** Deterministic JSON object of string members (sorted): the clear form of the sealed payload that re-entry parses back. */
 static String payloadJson(Map<String,String> inputs){
  StringBuilder b=new StringBuilder("{");boolean first=true;
  for(var e:new TreeMap<>(inputs).entrySet()){
   if(!first)b.append(',');first=false;
   b.append(ObservationGovernanceHttpHandler.json(e.getKey())).append(':').append(ObservationGovernanceHttpHandler.json(e.getValue()));
  }
  return b.append('}').toString();
 }
 private static String digest(Map<String,String> inputs){
  try{
   StringBuilder b=new StringBuilder();
   new TreeMap<>(inputs).forEach((k,v)->b.append(k.length()).append(':').append(k).append(v.length()).append(':').append(v).append('|'));
   return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b.toString().getBytes(StandardCharsets.UTF_8)));
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 /** QuarantineSink: records the untrusted measurement (sealed, digest-addressed) and emits observation.quarantined. Idempotent by command id. */
 @Override public void quarantine(TrustedAccessContext a,QuarantineRequest q){
  need(a,"observation.write");
  if(seal==null)throw new Refused("seal_unavailable");
  if(q==null||!REASON.matcher(q.reasonCode()).matches())throw new Refused("invalid_quarantine");
  byte[] clear=payloadJson(q.inputs()).getBytes(StandardCharsets.UTF_8);
  byte[] sealed=seal.apply(clear);
  if(sealed==null||sealed.length==0||Arrays.equals(sealed,clear))throw new Refused("seal_unavailable"); // never persist clear text
  String digest=digest(q.inputs());
  tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT payload_digest FROM observation_quarantine WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,q.commandId());
    try(ResultSet r=s.executeQuery()){if(r.next()){if(!digest.equals(r.getString(1)))throw new Refused("command_id_reused");return null;}}
   }
   try(PreparedStatement s=c.prepareStatement("SELECT identity_status FROM patient_master_index WHERE patient_id=?")){
    s.setQueryTimeout(5);s.setObject(1,q.patient());
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");if("MERGED".equals(r.getString(1)))throw new Refused("patient_merged");}
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO observation_quarantine (tenant_id,facility_id,quarantine_id,command_id,patient_id,encounter_id,operation,observation_code,unit,reason_code,policy_id,payload_digest,sealed_payload,status,quarantined_by,quarantined_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'QUARANTINED',?,?)",
    a.tenantId(),a.facilityId(),id,q.commandId(),q.patient(),q.encounter(),q.operation(),q.code(),q.unit(),q.reasonCode(),q.policyId(),digest,sealed,a.actorId(),q.at());
   outbox(c,a,"observation_quarantine",id,"observation.quarantined",q.commandId());
   return null;
  });
 }
 /** A different person (rule observation.held_second_person) decides the quarantine: RELEASED (reviewed, plausible) or DISCARDED. Neither writes an observation; a RELEASED item is re-entered once through ObservationReentryService (V054). */
 public void resolve(TrustedAccessContext a,UUID quarantineId,boolean release,String resolutionCode,Instant now){
  need(a,"observation:quarantine_resolve");
  if(resolutionCode==null||!REASON.matcher(resolutionCode).matches())throw new Refused("invalid_resolution");
  tx(c->{
   UUID by;String status;
   try(PreparedStatement s=c.prepareStatement("SELECT quarantined_by,status FROM observation_quarantine WHERE quarantine_id=?")){
    s.setQueryTimeout(5);s.setObject(1,quarantineId);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");by=r.getObject(1,UUID.class);status=r.getString(2);}
   }
   if(!"QUARANTINED".equals(status))throw new Refused("quarantine_resolved");
   if(by.equals(a.actorId())&&WorkflowRules.on(c,a,WorkflowRule.OBSERVATION_HELD_SECOND_PERSON))throw new Refused("maker_checker");
   if(exec(c,"UPDATE observation_quarantine SET status=?,resolved_by=?,resolved_at=?,resolution_code=? WHERE quarantine_id=? AND status='QUARANTINED'",
      release?"RELEASED":"DISCARDED",a.actorId(),now,resolutionCode,quarantineId)!=1)throw new Refused("quarantine_resolved");
   outbox(c,a,"observation_quarantine",quarantineId,release?"observation.quarantine_released":"observation.quarantine_discarded",UUID.randomUUID());
   return null;
  });
 }
 /**
  * The reviewed payload of a RELEASED quarantine that has not been re-entered, for the re-entry service. Needs observation:quarantine_reenter.
  * The sealed payload is opened and re-checked against its stored digest (a tampered or foreign payload fails closed). Scope comes from the bound context
  * (row level security): another facility's or tenant's quarantine is simply not found.
  */
 public Reentry releasedForReentry(TrustedAccessContext a,UUID quarantineId){
  need(a,"observation:quarantine_reenter");
  if(open==null)throw new Refused("seal_unavailable");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT command_id,patient_id,encounter_id,operation,payload_digest,sealed_payload,status,reentered_at FROM observation_quarantine WHERE quarantine_id=?")){
    s.setQueryTimeout(5);s.setObject(1,quarantineId);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     if(!"RELEASED".equals(r.getString(7)))throw new Refused("quarantine_not_released");
     if(r.getTimestamp(8)!=null)throw new Refused("already_reentered");
     Map<String,String> inputs=new LinkedHashMap<>();
     try{
      byte[] clear=open.apply(r.getBytes(6));
      for(var e:org.medicuria.registration.PatientRegistryHttpHandler.parse(clear).entrySet()){
       if(!(e.getValue() instanceof String v))throw new Refused("payload_invalid");
       inputs.put(e.getKey(),v);
      }
     }catch(Refused x){throw x;}catch(RuntimeException x){throw new Refused("payload_invalid");}
     if(!digest(inputs).equals(r.getString(5)))throw new Refused("payload_invalid");
     return new Reentry(quarantineId,r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),Map.copyOf(inputs));
    }
   }
  });
 }
 /** Marks the quarantine re-entered exactly once (after the observation command succeeded or replayed). A second mark is an idempotent no-op. */
 public void markReentered(TrustedAccessContext a,UUID quarantineId,Instant now){
  need(a,"observation:quarantine_reenter");
  tx(c->{
   if(exec(c,"UPDATE observation_quarantine SET reentered_by=?,reentered_at=? WHERE quarantine_id=? AND status='RELEASED' AND reentered_at IS NULL",a.actorId(),now,quarantineId)==1){
    outbox(c,a,"observation_quarantine",quarantineId,"observation.quarantine_reentered",UUID.randomUUID());
    return null;
   }
   try(PreparedStatement s=c.prepareStatement("SELECT status FROM observation_quarantine WHERE quarantine_id=?")){
    s.setQueryTimeout(5);s.setObject(1,quarantineId);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     if(!"RELEASED".equals(r.getString(1)))throw new Refused("quarantine_not_released");
    }
   }
   return null; // already re-entered
  });
 }
 /** Released quarantines awaiting re-entry, oldest first (same cursor convention as listOpen). Never returns the sealed payload. */
 public QuarantinePage listReleased(TrustedAccessContext a,UUID afterId,int limit){
  need(a,"observation:quarantine_read");
  return page(a,"RELEASED",true,afterId,limit);
 }
 /** Open quarantines, oldest first, cursor-paged by the id of the last row of the previous page. Never returns the sealed payload. */
 public QuarantinePage listOpen(TrustedAccessContext a,UUID afterId,int limit){
  need(a,"observation:quarantine_read");
  return page(a,"QUARANTINED",false,afterId,limit);
 }
 /** The page statement. No value is ever written into the text: the status is a bound parameter and the only variable parts are these fixed fragments. */
 // ---------------------------------------------------------------------------- "Device readings must be verified" (V1061; default off)
 public record DeviceProposal(UUID proposalId,boolean required,String reason,UUID proposedBy,Instant proposedAt){}
 /** secondPerson: whether a change needs another person (V1062, default off); pending: the open proposal, if any. */
 public record DeviceVerification(long version,boolean required,String reason,UUID changedBy,Instant changedAt,boolean secondPerson,long modeVersion,DeviceProposal pending){}
 private static final String DEVICE_AUTHORITY="medicuria:m06/device-reading-verification";
 /** The device verification setting, its approval mode and the open proposal, read together. */
 private static DeviceVerification deviceSetting(Connection c,TrustedAccessContext a) throws SQLException {
  long version=0;boolean required=false;String reason=null;UUID by=null;Instant at=null;   // no row: observation_device_verification_default()
  try(PreparedStatement s=c.prepareStatement("SELECT version,required,reason,changed_by,changed_at FROM observation_device_verification_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next()){version=r.getLong(1);required=r.getBoolean(2);reason=r.getString(3);by=r.getObject(4,UUID.class);at=r.getTimestamp(5).toInstant();}}
  }
  long modeVersion=0;boolean second=false;
  try(PreparedStatement s=c.prepareStatement("SELECT version,second_person FROM observation_device_verification_approval_mode WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next()){modeVersion=r.getLong(1);second=r.getBoolean(2);}}
  }
  DeviceProposal pending=null;
  try(PreparedStatement s=c.prepareStatement("SELECT proposal_id,required,reason,proposed_by,proposed_at FROM observation_device_verification_proposals WHERE tenant_id=? AND facility_id=? AND status='PROPOSED'")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next())pending=new DeviceProposal(r.getObject(1,UUID.class),r.getBoolean(2),r.getString(3),r.getObject(4,UUID.class),r.getTimestamp(5).toInstant());}
  }
  return new DeviceVerification(version,required,reason,by,at,second,modeVersion,pending);
 }
 private static void lockDevice(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))")){s.setQueryTimeout(5);s.setString(1,"device-verification|"+a.tenantId()+"|"+a.facilityId());s.execute();}
 }
 private static void deviceEvent(Connection c,TrustedAccessContext a,long revision,String type,UUID command,String payload) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'observation_device_verification_setting',?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),a.facilityId(),Math.max(1,revision),type,command,payload);
 }
 private static void applyDevice(Connection c,TrustedAccessContext a,UUID command,long next,boolean required,String reason,UUID author,Instant now) throws SQLException {
  exec(c,"INSERT INTO observation_device_verification_settings (tenant_id,facility_id,version,command_id,required,reason,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),next,command,required,reason,author,now);
  deviceEvent(c,a,next,"observation.device_verification_setting.changed",command,"{\"required\":"+required+",\"version\":"+next+"}");
 }
 private <T> T audited(TrustedAccessContext a,String op,UUID command,Work<T> w){
  try{need(a,org.medicuria.safety.FacilitySafetySettings.MANAGE);return tx(c->{T out=w.run(c);org.medicuria.safety.SafetyAudit.record(c,a,null,"M06",op,command,DEVICE_AUTHORITY,"OK",null);return out;});}
  catch(Refused r){org.medicuria.safety.SafetyAudit.recordRefusal(connections,a,null,"M06",op,command,DEVICE_AUTHORITY,r.code());throw r;}
 }
 /** For the admission guard: whether device readings must be verified now (the trusted context's facility). */
 public boolean deviceVerificationRequired(){
  try{return tx(c->{try(PreparedStatement s=c.prepareStatement("SELECT observation_device_verification_required(NULLIF(current_setting('app.tenant_id',true),'')::uuid,NULLIF(current_setting('app.facility_id',true),'')::uuid)")){
   s.setQueryTimeout(5);try(ResultSet r=s.executeQuery()){r.next();return r.getBoolean(1);}}});}
  catch(Refused e){throw new SourceUnavailableException("device verification setting");}
 }
 /** The setting in force, the approval mode and any open proposal; anyone who reads observations may read it. */
 public DeviceVerification deviceVerification(TrustedAccessContext a){
  if(!a.capabilities().contains(org.medicuria.safety.FacilitySafetySettings.MANAGE))need(a,"observation.read");
  return tx(c->deviceSetting(c,a));
 }
 /**
  * A change of the setting by an administrator (observation:settings_manage), with a reason; optimistic on the version read; idempotent by command id.
  * Approval mode OFF (default): a new version applies at once. ON: the change becomes the one open proposal, applied when another person approves it.
  */
 public DeviceVerification changeDeviceVerification(TrustedAccessContext a,UUID command,long expected,boolean required,String reason,Instant now){
  Objects.requireNonNull(command);
  if(reason==null||reason.strip().length()<3||reason.length()>512||expected<0)throw new Refused("invalid_settings");
  return audited(a,"settings.device_verification.change",command,c->{
   lockDevice(c,a);
   try(PreparedStatement s=c.prepareStatement("SELECT version,required,changed_by FROM observation_device_verification_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(r.getLong(1)!=expected+1||r.getBoolean(2)!=required||!a.actorId().equals(r.getObject(3,UUID.class)))throw new Refused("command_id_reused");
     return deviceSetting(c,a);
    }}
   }
   try(PreparedStatement s=c.prepareStatement("SELECT base_version,required,proposed_by FROM observation_device_verification_proposals WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(r.getLong(1)!=expected||r.getBoolean(2)!=required||!a.actorId().equals(r.getObject(3,UUID.class)))throw new Refused("command_id_reused");
     return deviceSetting(c,a);
    }}
   }
   var cur=deviceSetting(c,a);
   if(cur.version()!=expected)throw new Refused("stale_version");
   if(!cur.secondPerson()){applyDevice(c,a,command,expected+1,required,reason.strip(),a.actorId(),now);return deviceSetting(c,a);}
   if(cur.pending()!=null)throw new Refused("proposal_pending");
   exec(c,"INSERT INTO observation_device_verification_proposals (tenant_id,facility_id,proposal_id,command_id,base_version,required,reason,status,proposed_by,proposed_at) VALUES (?,?,?,?,?,?,?,'PROPOSED',?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),command,expected,required,reason.strip(),a.actorId(),now);
   deviceEvent(c,a,now.toEpochMilli(),"observation.device_verification_setting.proposed",command,"{\"required\":"+required+"}");
   return deviceSetting(c,a);
  });
 }
 /** Another person approves or rejects the open proposal. Approving writes the next version as the proposer's change; a stale proposal is refused. */
 public DeviceVerification decideDeviceVerification(TrustedAccessContext a,UUID proposal,boolean approve,Instant now){
  Objects.requireNonNull(proposal);
  return audited(a,"settings.device_verification."+(approve?"approve":"reject"),proposal,c->{
   lockDevice(c,a);
   var cur=deviceSetting(c,a);var p=cur.pending();
   if(p==null||!p.proposalId().equals(proposal))throw new Refused("not_found");
   if(p.proposedBy().equals(a.actorId()))throw new Refused("maker_checker");
   long base;UUID command;
   try(PreparedStatement s=c.prepareStatement("SELECT base_version,command_id FROM observation_device_verification_proposals WHERE tenant_id=? AND facility_id=? AND proposal_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,proposal);
    try(ResultSet r=s.executeQuery()){r.next();base=r.getLong(1);command=r.getObject(2,UUID.class);}
   }
   if(approve&&base!=cur.version())throw new Refused("stale_version");
   exec(c,"UPDATE observation_device_verification_proposals SET status=?,decided_by=?,decided_at=? WHERE tenant_id=? AND facility_id=? AND proposal_id=? AND status='PROPOSED'",
    approve?"APPROVED":"REJECTED",a.actorId(),now,a.tenantId(),a.facilityId(),proposal);
   if(approve)applyDevice(c,a,command,base+1,p.required(),p.reason(),p.proposedBy(),now);
   deviceEvent(c,a,now.toEpochMilli(),"observation.device_verification_setting.decided",proposal,"{\"approved\":"+approve+"}");
   return deviceSetting(c,a);
  });
 }
 /** Whether a change of the device setting needs a second person (default off). An administrator's audited decision; applies at once. */
 public DeviceVerification changeDeviceApprovalMode(TrustedAccessContext a,UUID command,long expected,boolean secondPerson,String reason,Instant now){
  Objects.requireNonNull(command);
  if(reason==null||reason.strip().length()<3||reason.length()>512||expected<0)throw new Refused("invalid_settings");
  return audited(a,"settings.device_verification.mode",command,c->{
   lockDevice(c,a);
   try(PreparedStatement s=c.prepareStatement("SELECT version,second_person,changed_by FROM observation_device_verification_approval_mode WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(r.getLong(1)!=expected+1||r.getBoolean(2)!=secondPerson||!a.actorId().equals(r.getObject(3,UUID.class)))throw new Refused("command_id_reused");
     return deviceSetting(c,a);
    }}
   }
   DeviceVerification held=deviceSetting(c,a);
   if(held.modeVersion()!=expected)throw new Refused("stale_version");
   // Letting one person do both steps waits for another person, who makes the same change (V1590): the setting still asks for two. The words are kept with the change.
   if(held.secondPerson()&&!secondPerson&&org.medicuria.workflowrules.WorkflowRules.choiceWaits(c,a,command,"observation.device_verification.second_person",expected,"HOSPITAL_CHOICE",now))return held;
   exec(c,"INSERT INTO observation_device_verification_approval_mode (tenant_id,facility_id,version,command_id,second_person,reason,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),expected+1,command,secondPerson,reason.strip(),a.actorId(),now);
   deviceEvent(c,a,expected+1,"observation.device_verification_mode.changed",command,"{\"secondPerson\":"+secondPerson+"}");
   return deviceSetting(c,a);
  });
 }
 /** Drawing 21: observation corrections waiting for a second person in the caller's facility and care scope (V962). Read-only. */
 public List<ObservationCorrectionQueue.Row> pendingCorrections(TrustedAccessContext a,int limit){
  if(!a.capabilities().contains("observation.read"))throw new Refused("permission_denied");
  if(limit<1||limit>200)throw new Refused("invalid_page");
  return tx(c->ObservationCorrectionQueue.pending(c,a,limit));
 }
 static String pageSql(boolean awaitingReentry,boolean after){
  return "SELECT quarantine_id,patient_id,encounter_id,operation,observation_code,unit,reason_code,status,quarantined_at FROM observation_quarantine WHERE status=?"
    +(awaitingReentry?" AND reentered_at IS NULL":"")
    +(after?" AND (quarantined_at,quarantine_id) > (SELECT quarantined_at,quarantine_id FROM observation_quarantine WHERE quarantine_id=?)":"")
    +" ORDER BY quarantined_at,quarantine_id LIMIT ?";
 }
 /** One page of held measurements. One row more than asked is read, to know whether another page follows. */
 private QuarantinePage page(TrustedAccessContext a,String status,boolean awaitingReentry,UUID afterId,int limit){
  if(limit<1||limit>100)throw new Refused("invalid_page");
  return tx(c->{
   String sql=pageSql(awaitingReentry,afterId!=null);
   List<QuarantineRow> rows=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement(sql)){
    s.setQueryTimeout(5);int i=1;s.setString(i++,status);if(afterId!=null)s.setObject(i++,afterId);s.setInt(i,limit+1);
    try(ResultSet r=s.executeQuery()){while(r.next())rows.add(new QuarantineRow(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getString(8),r.getTimestamp(9).toInstant()));}
   }
   boolean more=rows.size()>limit;
   List<QuarantineRow> shown=more?rows.subList(0,limit):rows;
   return new QuarantinePage(List.copyOf(shown),more?shown.get(shown.size()-1).quarantineId():null);
  });
 }
}
