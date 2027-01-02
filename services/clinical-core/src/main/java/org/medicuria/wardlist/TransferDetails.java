package org.medicuria.wardlist;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 transfer request details (V801/R801; 2-doctor.html "Transfer coordination"): the reason, the condition now and the care during the move,
 * and whether an escort is needed. The encounter's request_transfer command keeps the destination ward; these details travel with it.
 * Append-only: a correction is a new revision. Each entry writes clinical_outbox 'transfer.details_recorded' (references only) in the same
 * transaction. Idempotent by commandId (same person, same content = replay; other content = command_id_reused).
 * Recording needs medication:prescribe or nursing_task:perform; reading also accepts nursing_task:read. The stay must hold a bed.
 */
public final class TransferDetails {
 private TransferDetails(){}
 public record Entry(UUID command,String reason,String careDuringMove,boolean escortNeeded,UUID destinationWard){}
 public record Outcome(boolean replayed,int revision){}

 static String text(String raw,int max){
  if(raw==null)throw new StayDetails.Refused("invalid_input");
  String v=raw.strip();
  if(v.isEmpty()||v.length()>max)throw new StayDetails.Refused("invalid_input");
  return v;
 }
 static void checkRecord(TrustedAccessContext a,Entry e){
  if(!a.capabilities().contains(StayDetails.NURSE)&&!a.capabilities().contains(StayDetails.PRESCRIBER))throw new StayDetails.Refused("permission_denied");
  if(e==null||e.command()==null)throw new StayDetails.Refused("invalid_input");
  String r=text(e.reason(),500);text(e.careDuringMove(),1000);
  if(r.chars().anyMatch(ch->ch<0x20||ch==0x7f))throw new StayDetails.Refused("invalid_input");
  if(e.careDuringMove().chars().anyMatch(ch->ch<0x20&&ch!='\n'))throw new StayDetails.Refused("invalid_input");
 }
 static String digest(Entry e){
  String s="transfer-details-v1|"+e.reason().strip().length()+":"+e.reason().strip()+"|"+e.careDuringMove().strip().length()+":"+e.careDuringMove().strip()+"|"+e.escortNeeded()+"|"+e.destinationWard();
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}catch(java.security.NoSuchAlgorithmException x){throw new IllegalStateException(x);}
 }
 private static PreparedStatement ps(Connection c,String sql,Object... b)throws SQLException{
  PreparedStatement s=c.prepareStatement(sql);s.setQueryTimeout(5);
  for(int i=0;i<b.length;i++){if(b[i] instanceof Instant t)s.setObject(i+1,OffsetDateTime.ofInstant(t,ZoneOffset.UTC));else s.setObject(i+1,b[i]);}
  return s;
 }
 private static String iso(ResultSet r,int i)throws SQLException{OffsetDateTime t=r.getObject(i,OffsetDateTime.class);return t==null?null:t.toInstant().toString();}

 /** The current details (latest revision) or null, and the revisions, newest first (at most 20). */
 public static Map<String,Object> read(Connection c,TrustedAccessContext a,UUID encounter,UUID patient)throws SQLException{
  StayDetails.checkRead(a);
  List<Map<String,Object>> all=new ArrayList<>();
  try(PreparedStatement s=ps(c,"SELECT revision,reason,care_during_move,escort_needed,destination_ward_id,recorded_by,recorded_at FROM ward_transfer_details WHERE tenant_id=? AND facility_id=? AND encounter_id=? AND patient_id=? ORDER BY revision DESC LIMIT 20",
    a.tenantId(),a.facilityId(),encounter,patient);ResultSet r=s.executeQuery()){
   while(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("revision",r.getInt(1));m.put("reason",r.getString(2));m.put("careDuringMove",r.getString(3));m.put("escortNeeded",r.getBoolean(4));
    m.put("destinationWardId",r.getString(5));m.put("recordedBy",r.getString(6));m.put("recordedAt",iso(r,7));
    all.add(m);
   }
  }
  Map<String,Object> res=new LinkedHashMap<>();
  res.put("encounterId",encounter.toString());res.put("revision",all.isEmpty()?0:all.get(0).get("revision"));
  res.put("details",all.isEmpty()?null:all.get(0));res.put("history",all);
  return res;
 }

 public static Outcome record(Connection c,TrustedAccessContext a,UUID encounter,UUID patient,Entry e,Instant now)throws SQLException{
  checkRecord(a,e);
  UUID t=a.tenantId(),f=a.facilityId();
  String digest=digest(e);
  try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","transfer-details|"+t+"|"+f+"|"+encounter)){s.executeQuery().close();}
  try(PreparedStatement s=ps(c,"SELECT revision,encounter_id,content_digest,recorded_by FROM ward_transfer_details WHERE tenant_id=? AND facility_id=? AND command_id=?",t,f,e.command());
      ResultSet r=s.executeQuery()){
   if(r.next()){
    if(!encounter.equals(r.getObject(2,UUID.class))||!digest.equals(r.getString(3))||!a.actorId().equals(r.getObject(4,UUID.class)))throw new StayDetails.Refused("command_id_reused");
    return new Outcome(true,r.getInt(1));
   }
  }
  int latest=0;
  try(PreparedStatement s=ps(c,"SELECT max(revision) FROM ward_transfer_details WHERE tenant_id=? AND facility_id=? AND encounter_id=?",t,f,encounter);ResultSet r=s.executeQuery()){if(r.next())latest=r.getInt(1);}
  int rev=latest+1;
  try(PreparedStatement s=ps(c,"INSERT INTO ward_transfer_details(tenant_id,facility_id,encounter_id,revision,command_id,patient_id,destination_ward_id,reason,care_during_move,escort_needed,content_digest,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    t,f,encounter,rev,e.command(),patient,e.destinationWard(),e.reason().strip(),e.careDuringMove().strip(),e.escortNeeded(),digest,a.actorId(),now)){s.executeUpdate();}
  try(PreparedStatement s=ps(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'transfer_details',?,?,'transfer.details_recorded',1,?,'{}'::jsonb)",
    t,f,UUID.randomUUID(),encounter,(long)rev,e.command())){s.executeUpdate();}
  // The command audit, in the transaction of the change: without its record the change is not saved.
  SafetyAudit.record(c,a,patient,"M04","transfer.details_recorded",e.command(),"STAFF-JOB-RIGHT","OK",null);
  return new Outcome(false,rev);
 }
}
