package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 note attachment references: a FAIL-CLOSED contract, not a file store. Bytes and malware scanning are external decisions (object store, scanner);
 * this class only records a pointer, a content digest and an explicit scan state. A reference is born PENDING; only a different identity holding
 * attachment:scan-result may record CLEAN/INFECTED/SCAN_FAILED together with the scanner engine and report digest (the database refuses a self-scan and
 * refuses any change after the first result). {@link #isReleasable} is true only for CLEAN and consent-not-withdrawn; every other state, a missing row
 * and any database error answer false. Nothing here ever opens, fetches or scans a file.
 */
public final class AttachmentReferenceJdbc {
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Registration(UUID noteRef,String storageRef,String contentSha256,String mediaType,long sizeBytes,UUID consentRef){}
 public record ScanResult(String status,String engine,String reportSha256){}
 public record Result(UUID attachmentId,boolean replayed){}
 private static final Set<String> RESULT_STATES=Set.of("CLEAN","INFECTED","SCAN_FAILED");
 private static final Pattern STORAGE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{7,255}$");
 private static final Pattern SHA=Pattern.compile("^[0-9a-f]{64}$");
 private static final Pattern MEDIA=Pattern.compile("^[a-z]+/[a-z0-9.+\\-]{1,80}$");
 private static final Pattern ENGINE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:\\-]{1,63}$");
 private final BedOccupancyJdbc.Connections connections;
 public AttachmentReferenceJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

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
  String state=e.getSQLState()==null?"":e.getSQLState();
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
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'note_attachment',?,1,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),id,type,correlation);
 }
 private static void validate(Registration r){
  if(r==null||r.noteRef()==null||r.consentRef()==null||r.storageRef()==null||!STORAGE.matcher(r.storageRef()).matches()||r.contentSha256()==null||!SHA.matcher(r.contentSha256()).matches()
     ||r.mediaType()==null||!MEDIA.matcher(r.mediaType()).matches()||r.sizeBytes()<1||r.sizeBytes()>536870912L)throw new Refused("invalid_attachment");
  if(r.storageRef().contains("..")||r.storageRef().contains("//"))throw new Refused("invalid_attachment");
 }

 /** Registers a reference in PENDING. Idempotent by command id; the same command id with different content is refused. */
 public Result register(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,Registration r,Instant now){
  need(a,"attachment:register");validate(r);
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT attachment_id,encounter_id,patient_id,note_ref,content_sha256,storage_ref FROM note_attachment_refs WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet rs=s.executeQuery()){
     if(rs.next()){
      if(!encounter.equals(rs.getObject(2,UUID.class))||!patient.equals(rs.getObject(3,UUID.class))||!r.noteRef().equals(rs.getObject(4,UUID.class))
         ||!r.contentSha256().equals(rs.getString(5))||!r.storageRef().equals(rs.getString(6)))throw new Refused("command_id_reused");
      return new Result(rs.getObject(1,UUID.class),true);
     }
    }
   }
   try(PreparedStatement s=c.prepareStatement("SELECT identity_status FROM patient_master_index WHERE patient_id=?")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet rs=s.executeQuery()){if(!rs.next())throw new Refused("not_found");if("MERGED".equals(rs.getString(1)))throw new Refused("patient_merged");}
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO note_attachment_refs (tenant_id,facility_id,attachment_id,command_id,patient_id,encounter_id,note_ref,storage_ref,content_sha256,media_type,size_bytes,consent_ref,scan_status,registered_by,registered_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,?)",
    a.tenantId(),a.facilityId(),id,command,patient,encounter,r.noteRef(),r.storageRef(),r.contentSha256(),r.mediaType(),r.sizeBytes(),r.consentRef(),a.actorId(),now);
   outbox(c,a,id,"attachment.registered",command);
   return new Result(id,false);
  });
 }

 /**
  * Records the EXTERNAL scanner's verdict. Requires attachment:scan-result, which only a scanner integration identity may hold; the report digest and
  * engine name are mandatory so a verdict cannot be asserted without evidence. A verdict is final.
  */
 public void recordScanResult(TrustedAccessContext a,UUID attachmentId,ScanResult r,Instant now){
  need(a,"attachment:scan-result");
  if(r==null||r.status()==null||!RESULT_STATES.contains(r.status())||r.engine()==null||!ENGINE.matcher(r.engine()).matches()||r.reportSha256()==null||!SHA.matcher(r.reportSha256()).matches())
   throw new Refused("invalid_scan_result");
  tx(c->{
   String status;
   try(PreparedStatement s=c.prepareStatement("SELECT scan_status,registered_by FROM note_attachment_refs WHERE attachment_id=?")){
    s.setQueryTimeout(5);s.setObject(1,attachmentId);
    try(ResultSet rs=s.executeQuery()){
     if(!rs.next())throw new Refused("not_found");
     status=rs.getString(1);
     if(a.actorId().equals(rs.getObject(2,UUID.class)))throw new Refused("self_scan_refused");
    }
   }
   if(!"PENDING".equals(status))throw new Refused("scan_already_recorded");
   if(exec(c,"UPDATE note_attachment_refs SET scan_status=?,scan_engine=?,scan_report_sha256=?,scanned_by=?,scanned_at=? WHERE attachment_id=? AND scan_status='PENDING'",
      r.status(),r.engine(),r.reportSha256(),a.actorId(),now,attachmentId)!=1)throw new Refused("scan_already_recorded");
   outbox(c,a,attachmentId,"attachment.scanned",UUID.randomUUID());
   return null;
  });
 }

 /** Consent withdrawal permanently blocks release of this reference. */
 public void withdrawConsent(TrustedAccessContext a,UUID attachmentId,Instant now){
  need(a,"attachment:withdraw-consent");
  tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT consent_withdrawn_at FROM note_attachment_refs WHERE attachment_id=?")){
    s.setQueryTimeout(5);s.setObject(1,attachmentId);
    try(ResultSet rs=s.executeQuery()){if(!rs.next())throw new Refused("not_found");if(rs.getTimestamp(1)!=null)throw new Refused("already_withdrawn");}
   }
   if(exec(c,"UPDATE note_attachment_refs SET consent_withdrawn_by=?,consent_withdrawn_at=? WHERE attachment_id=? AND consent_withdrawn_at IS NULL",a.actorId(),now,attachmentId)!=1)throw new Refused("already_withdrawn");
   outbox(c,a,attachmentId,"attachment.consent_withdrawn",UUID.randomUUID());
   return null;
  });
 }

 /** Fail closed: true ONLY for an in-scope, scanned-CLEAN reference whose consent has not been withdrawn. Any error or absence is false. */
 public boolean isReleasable(TrustedAccessContext a,UUID attachmentId){
  if(!a.capabilities().contains("attachment:read"))return false;
  try{
   return tx(c->{
    try(PreparedStatement s=c.prepareStatement("SELECT scan_status,consent_withdrawn_at FROM note_attachment_refs WHERE attachment_id=?")){
     s.setQueryTimeout(5);s.setObject(1,attachmentId);
     try(ResultSet rs=s.executeQuery()){return rs.next()&&"CLEAN".equals(rs.getString(1))&&rs.getTimestamp(2)==null;}
    }
   });
  }catch(RuntimeException e){return false;}
 }

 /** Metadata of the references of one note (never the storage pointer: that is only revealed through a release decision). */
 public List<Map<String,Object>> listForNote(TrustedAccessContext a,UUID noteRef){
  need(a,"attachment:read");
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT attachment_id,media_type,size_bytes,scan_status,consent_withdrawn_at,registered_at FROM note_attachment_refs WHERE note_ref=? ORDER BY registered_at,attachment_id")){
    s.setQueryTimeout(5);s.setObject(1,noteRef);
    try(ResultSet rs=s.executeQuery()){while(rs.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("attachmentId",rs.getString(1));m.put("mediaType",rs.getString(2));m.put("sizeBytes",rs.getLong(3));m.put("scanStatus",rs.getString(4));
     m.put("consentWithdrawn",rs.getTimestamp(5)!=null);m.put("releasable","CLEAN".equals(rs.getString(4))&&rs.getTimestamp(5)==null);m.put("registeredAt",rs.getTimestamp(6).toInstant().toString());out.add(m);
    }}
   }
   return out;
  });
 }
}
