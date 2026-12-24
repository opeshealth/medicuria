package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.api.WorkByJob;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 professional-authority registry and the fail-closed signing gate. The registry is EMPTY by default and this code defines no profession,
 * credential or privilege vocabulary: privilege codes are supplied by the hospital's credentialing process and only shape-checked. The gate
 * ({@link SigningAuthorityGate}) answers true only when an unrevoked, in-validity grant for exactly that practitioner and privilege exists in the
 * caller's scope; no row, expiry, revocation, a database error and an unconfigured gate all answer false. One hospital setting changes "no row":
 * authority.workByJobAllowed (V1214, off until switched on) lets the signing right of the job stand in for an entry nobody has recorded yet. The act is
 * then listed as "by job, registration not verified"; expiry, withdrawal and a rejected credential still refuse. For a NOTE the same is the default since
 * V1219 (rule note.registration_before_signing, off): a doctor whose job is approved signs their own notes, unless the hospital recorded "no" to that setting.
 */
public final class ProfessionalAuthorityJdbc implements SigningAuthorityGate {
 /**
  * Production seam: a gate that, for every question, opens a connection from the restricted-role pool and binds it to the CALLER's verified tenant/facility/actor
  * (so RLS limits the answer to that facility's registry) before asking the registry. Any failure answers false.
  */
 public static SigningAuthorityGate scopedRegistryGate(javax.sql.DataSource dataSource){
  Objects.requireNonNull(dataSource);
  return new SigningAuthorityGate(){
   /** May this person sign now? Every failure is a no: a signature is never allowed because a check could not run. */
   @Override public boolean maySign(TrustedAccessContext a,UUID p,String c,Instant t){
    if(a==null)return false;
    try{
     return new ProfessionalAuthorityJdbc(()->{
      Connection k=dataSource.getConnection();
      try{k.setAutoCommit(false);ScopedDbTransaction.bind(k,a);return k;}
      catch(SQLException|RuntimeException e){try{k.close();}catch(SQLException ignored){}throw e;}
     }).maySign(a,p,c,t);
    }catch(RuntimeException e){return false;}
   }
   @Override public boolean maySignInTransaction(Connection writing,TrustedAccessContext a,UUID p,String c,Instant t){return lockGrant(writing,a,p,c,t);}
  };
 }
 /**
  * Lock order for a signature: the case row first (FOR UPDATE, LongitudinalJdbcPersistence), then one grant row (FOR SHARE, here). A revocation locks only the
  * grant row, so the two cannot deadlock. Whoever locks the grant first wins: a revocation waits for a signature already being written and is then recorded
  * after it; a signature waits for a revocation in progress, sees it once committed, and is refused (or uses another current grant). A lock timeout refuses.
  */
 private static boolean lockGrant(Connection writing,TrustedAccessContext a,UUID practitioner,String code,Instant at){
  if(writing==null||a==null||practitioner==null||at==null||code==null||!CODE.matcher(code).matches())return false;
  try(PreparedStatement s=writing.prepareStatement("SELECT 1 FROM professional_authority_grants WHERE tenant_id=? AND facility_id=? AND practitioner_id=? AND privilege_code=? "
    +"AND revoked_at IS NULL AND valid_from<=? AND (valid_until IS NULL OR valid_until>?) "
    +"AND "+TRUSTED_TIME+" ORDER BY grant_id LIMIT 1 FOR SHARE")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,practitioner);s.setString(4,code);s.setTimestamp(5,Timestamp.from(at));s.setTimestamp(6,Timestamp.from(at));s.setTimestamp(7,Timestamp.from(at));
   try(ResultSet rs=s.executeQuery()){if(rs.next())return true;}
   return signByJob(writing,a,practitioner,code,at);
  }catch(SQLException e){return false;}
 }
 /** The job right that signs a note: note.sign for a signature or an amendment, note.cosign for a co-signature; NoteActions asks for the exact one. */
 private static boolean signsByJob(TrustedAccessContext a,UUID practitioner){
  return practitioner.equals(a.actorId())&&(a.capabilities().contains("note.sign")||a.capabilities().contains("note.cosign"));
 }
 /** Lists the signature as work by job in the transaction that writes it; the V1214 trigger refuses the row when the setting or the register does not allow it. */
 private static boolean signByJob(Connection writing,TrustedAccessContext a,UUID practitioner,String code,Instant at) throws SQLException {
  if(!signsByJob(a,practitioner))return false;
  // The case transaction binds tenant, facility, patient and encounter but no person (LongitudinalJdbcScope). The database lets only the signed-in
  // person work by job, so it is told who that is, from the verified identity and for this transaction only.
  try(PreparedStatement s=writing.prepareStatement("SELECT set_config('app.actor_id',?,true)")){s.setQueryTimeout(5);s.setString(1,a.actorId().toString());s.execute();}
  try(PreparedStatement s=writing.prepareStatement("INSERT INTO professional_authority_job_uses (tenant_id,facility_id,practitioner_id,privilege_codes,operation,setting_version) "
    // V1219: no version when it is the rule note.registration_before_signing (off) that lets the person sign, not authority.workByJobAllowed.
    +"SELECT x.t,x.f,x.p,x.codes,'note.signature',x.v FROM (SELECT q.*,professional_authority_by_job(q.t,q.f,q.p,q.codes) v,professional_signature_by_job(q.t,q.f,q.p,q.codes) j FROM (SELECT ?::uuid t,?::uuid f,?::uuid p,ARRAY[?::text] codes) q) x "
    +"WHERE (x.v IS NOT NULL OR x.j) AND "+TRUSTED_TIME)){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,practitioner);s.setString(4,code);s.setTimestamp(5,Timestamp.from(at));
   return s.executeUpdate()==1;
  }
 }
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 /** {@code credentialId} is the verified V177 credential the privilege rests on. The database refuses a privilege without one, or one that outlasts it. */
 public record Grant(UUID practitionerId,String privilegeCode,String evidenceRef,Instant validFrom,Instant validUntil,UUID credentialId){}
 public record Result(UUID grantId,boolean replayed){}
 /** Trusted time: a signature time that differs from the database clock by more than five minutes is a clock fault and refuses. */
 private static final String TRUSTED_TIME="? BETWEEN clock_timestamp()-interval '5 minutes' AND clock_timestamp()+interval '5 minutes'";
 private static final Pattern CODE=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private static final Pattern EVIDENCE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$");
 private final BedOccupancyJdbc.Connections connections;
 public ProfessionalAuthorityJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused(map(e));}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState(),text=String.valueOf(e.getMessage());
  if(text.contains("credential_not_")||text.contains("privilege_outlasts_credential"))return "credential_not_usable";
  return switch(state){case "23505"->"conflict";case "42501"->"forbidden";case "23514","23503","23502"->"constraint_violation";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);
   for(int i=0;i<binds.length;i++){Object b=binds[i];if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,b);}
   return s.executeUpdate();
  }
 }
 private void outbox(Connection c,TrustedAccessContext a,UUID id,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'professional_authority',?,1,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),id,type,correlation);
 }

 /** Records a verified grant. The granter must hold authority:grant and cannot be the practitioner (self-grant refused). Idempotent by command id. */
 public Result grant(TrustedAccessContext a,UUID command,Grant g,Instant now){
  need(a,"authority:grant");
  if(g==null||g.practitionerId()==null||g.privilegeCode()==null||!CODE.matcher(g.privilegeCode()).matches()||g.evidenceRef()==null||!EVIDENCE.matcher(g.evidenceRef()).matches()
     ||g.validFrom()==null||(g.validUntil()!=null&&!g.validUntil().isAfter(g.validFrom())))throw new Refused("invalid_grant");
  if(a.actorId().equals(g.practitionerId()))throw new Refused("self_grant_refused");
  if(g.credentialId()==null)throw new Refused("credential_required");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT grant_id,practitioner_id,privilege_code,credential_id FROM professional_authority_grants WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet rs=s.executeQuery()){
     if(rs.next()){
      if(!g.practitionerId().equals(rs.getObject(2,UUID.class))||!g.privilegeCode().equals(rs.getString(3))||!g.credentialId().equals(rs.getObject(4,UUID.class)))throw new Refused("command_id_reused");
      return new Result(rs.getObject(1,UUID.class),true);
     }
    }
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO professional_authority_grants (tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,valid_until,granted_by,granted_at,credential_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,g.practitionerId(),g.privilegeCode(),g.evidenceRef(),g.validFrom(),g.validUntil(),a.actorId(),now,g.credentialId());
   outbox(c,a,id,"authority.granted",command);
   FacilityAudit.done(c,a,null,"M04","authority.granted",command);
   return new Result(id,false);
  });
 }

 /** Ends a privilege. Needs authority:grant. The row stays with who ended it and why. */
 public void revoke(TrustedAccessContext a,UUID grantId,String reasonCode,Instant now){
  need(a,"authority:grant");
  if(reasonCode==null||!CODE.matcher(reasonCode).matches())throw new Refused("invalid_reason");
  tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT revoked_at FROM professional_authority_grants WHERE grant_id=?")){
    s.setQueryTimeout(5);s.setObject(1,grantId);
    try(ResultSet rs=s.executeQuery()){if(!rs.next())throw new Refused("not_found");if(rs.getTimestamp(1)!=null)throw new Refused("already_revoked");}
   }
   // Waits for a signature that holds this grant (see lockGrant).
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM professional_authority_grants WHERE grant_id=? AND revoked_at IS NULL FOR NO KEY UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,grantId);try(ResultSet rs=s.executeQuery()){if(!rs.next())throw new Refused("already_revoked");}
   }
   // Stamped after the row lock: a signature this revocation had to wait for is never dated later than the revocation.
   if(exec(c,"UPDATE professional_authority_grants SET revoked_by=?,revoked_at=GREATEST(?,clock_timestamp()),revoke_reason=? WHERE grant_id=? AND revoked_at IS NULL",a.actorId(),now,reasonCode,grantId)!=1)throw new Refused("already_revoked");
   outbox(c,a,grantId,"authority.revoked",UUID.randomUUID());
   FacilityAudit.done(c,a,null,"M04","authority.revoked",grantId);
   return null;
  });
 }

 /** Fail closed. The caller's own scope decides (RLS); a practitioner id is only ever compared, never trusted to widen scope. */
 @Override public boolean maySign(TrustedAccessContext a,UUID practitionerId,String privilegeCode,Instant at){
  if(a==null||practitionerId==null||at==null||privilegeCode==null||!CODE.matcher(privilegeCode).matches())return false;
  try{
   return tx(c->{
    try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM professional_authority_grants WHERE practitioner_id=? AND privilege_code=? AND revoked_at IS NULL AND valid_from<=? AND (valid_until IS NULL OR valid_until>?) LIMIT 1")){
     s.setQueryTimeout(5);s.setObject(1,practitionerId);s.setString(2,privilegeCode);s.setTimestamp(3,Timestamp.from(at));s.setTimestamp(4,Timestamp.from(at));
     try(ResultSet rs=s.executeQuery()){if(rs.next())return true;}
    }
    return signsByJob(a,practitionerId)&&(WorkByJob.allows(c,a,List.of(privilegeCode))||WorkByJob.allowsSignature(c,a,List.of(privilegeCode)));
   });
  }catch(RuntimeException e){return false;}
 }
}
