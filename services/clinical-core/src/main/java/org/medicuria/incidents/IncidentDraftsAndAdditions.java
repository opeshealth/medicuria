package org.medicuria.incidents;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import org.medicuria.nursing.NursingDb;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.nursing.NursingHttpHandler;
import org.medicuria.nursing.NursingJson;
import org.medicuria.nursing.NursingModuleGate;
import org.medicuria.security.TrustedAccessContext;

/**
 * The unfinished incident report of one person, and information added to a sent report (V1180, drawing 2-doctor "Incidents"), M10 GATED BUILD.
 * A draft belongs to its author alone (row-level security) and states the revision it saw, so a second window cannot silently overwrite it.
 * An addition is append-only: the report itself never changes. A retry with the same command id replays. Audit and outbox are written in the
 * same transaction, without the text.
 */
public final class IncidentDraftsAndAdditions {
 /** Technical bounds of the closed JSON body (NursingJson), not hospital choices. */
 private static final int MAX_FIELDS=22,MAX_VALUE=1200;
 private final NursingHttpHandler.ScopedConnections connections;
 private final String authRef;
 public IncidentDraftsAndAdditions(NursingHttpHandler.ScopedConnections connections,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);
  if(!NursingModuleGate.wellFormedRef(authorizationRef))throw new Refused("module_not_authorized");
  this.authRef=authorizationRef;
 }
 private static void lock(Connection c,String key) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,key);s.execute();}
 }

 /** The caller's own draft: version 0 and no content when nothing was kept. */
 public Map<String,Object> draft(TrustedAccessContext a){
  NursingDb.need(a,"incident:report");
  return NursingDb.tx(connections.forActor(a),c->{
   IncidentJdbc.refuseDoctorWhenOff(c,a); // m10.doctor.mayReportIncidents
   Map<String,Object> m=new LinkedHashMap<>();m.put("version",0L);m.put("content",null);m.put("savedAt",null);
   try(PreparedStatement s=c.prepareStatement("SELECT revision,content::text,saved_at FROM incident_report_drafts WHERE author_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.actorId());
    try(ResultSet r=s.executeQuery()){if(r.next()){
     m.put("version",r.getLong(1));String text=r.getString(2);
     m.put("content",text==null?null:NursingJson.parseObject(text.getBytes(StandardCharsets.UTF_8)));m.put("savedAt",NursingDb.iso(r,3));
    }}
   }
   return m;
  });
 }
 /** Keeps the draft, or empties it when content is null. Plain text fields only. */
 public IncidentJdbc.Result saveDraft(TrustedAccessContext a,UUID command,long expectedVersion,Object content){
  NursingDb.need(a,"incident:report");
  if(command==null)throw new Refused("invalid_request");
  if(content!=null){
   if(!(content instanceof Map<?,?> fields)||fields.isEmpty()||fields.size()>MAX_FIELDS)throw new Refused("invalid_content");
   for(Map.Entry<?,?> e:fields.entrySet())if(!String.valueOf(e.getKey()).matches("[a-zA-Z]{1,24}")||!(e.getValue() instanceof String v)||v.length()>MAX_VALUE
     ||v.chars().anyMatch(ch->ch<0x20&&ch!='\n'&&ch!='\r'&&ch!='\t'))throw new Refused("invalid_content");
  }
  String json=content==null?null:NursingJson.canonical(content),digest=NursingJson.sha256(json==null?"":json);
  return NursingDb.tx(connections.forActor(a),c->{
   IncidentJdbc.refuseDoctorWhenOff(c,a); // m10.doctor.mayReportIncidents
   lock(c,"incident_draft:"+a.tenantId()+":"+a.facilityId()+":"+a.actorId());
   long current=0;UUID draft=null;
   try(PreparedStatement s=c.prepareStatement("SELECT revision,draft_id,last_command_id,content_digest FROM incident_report_drafts WHERE author_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.actorId());
    try(ResultSet r=s.executeQuery()){if(r.next()){
     current=r.getLong(1);draft=r.getObject(2,UUID.class);
     if(command.equals(r.getObject(3,UUID.class))){
      if(!digest.equals(r.getString(4)))throw new Refused("command_id_reused");
      return new IncidentJdbc.Result(Map.of("version",current),true);
     }
    }}
   }
   if(current!=expectedVersion)throw new Refused("version_conflict");
   boolean first=draft==null;UUID id=first?UUID.randomUUID():draft;long next=current+1;
   String sql=first?"INSERT INTO incident_report_drafts (revision,content,content_digest,last_command_id,authorization_ref,tenant_id,facility_id,author_id,draft_id) VALUES (?,?::jsonb,?,?,?,?,?,?,?)"
    :"UPDATE incident_report_drafts SET revision=?,content=?::jsonb,content_digest=?,last_command_id=?,authorization_ref=?,saved_at=transaction_timestamp() WHERE tenant_id=? AND facility_id=? AND author_id=? AND draft_id=?";
   try(PreparedStatement s=c.prepareStatement(sql)){
    s.setQueryTimeout(5);s.setLong(1,next);s.setString(2,json);s.setString(3,digest);s.setObject(4,command);s.setString(5,authRef);
    s.setObject(6,a.tenantId());s.setObject(7,a.facilityId());s.setObject(8,a.actorId());s.setObject(9,id);s.executeUpdate();
   }
   NursingDb.outbox(c,a,"nursing_incident_draft",id,next,json==null?"nursing_incident_draft.cleared":"nursing_incident_draft.saved",command,authRef,"\"revision\":"+next);
   return new IncidentJdbc.Result(Map.of("version",next),false);
  });
 }

 /** The person who reported the incident, the person it is given to, or a reader of the whole hospital list; anyone else gets the same answer as for an unknown report. */
 private static void readable(Connection c,TrustedAccessContext a,UUID incident) throws SQLException {
  // An incident somebody gave to a doctor stays open to them when doctors may not report: m10.doctor.mayReportIncidents is about reporting.
  if(IncidentJdbc.assignedTo(c,a,incident))return;
  IncidentJdbc.refuseDoctorWhenOff(c,a);
  try(PreparedStatement s=c.prepareStatement("SELECT reported_by FROM incident_reports WHERE incident_id=?")){
   s.setQueryTimeout(5);s.setObject(1,incident);
   try(ResultSet r=s.executeQuery()){
    if(!r.next()||(!a.capabilities().contains("incident:read_unit")&&!a.actorId().equals(r.getObject(1,UUID.class))))throw new Refused("not_found");
   }
  }
 }
 /** Every addition, oldest first. Who wrote it is only told as "by me": a hidden reporter must not be named by an addition. */
 public Map<String,Object> additions(TrustedAccessContext a,UUID incident){
  boolean right=a.capabilities().contains("incident:read")||a.capabilities().contains("incident:report")||a.capabilities().contains("incident:read_unit");
  return NursingDb.tx(connections.forActor(a),c->{
   // Whoever was given the incident reads it whole, also when their job has no incident right. Anyone else without a right is refused as before.
   if(!right&&!IncidentJdbc.assignedTo(c,a,incident))throw new Refused("permission_denied");
   readable(c,a,incident);
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT addition_id,body,recorded_at,recorded_by FROM incident_report_additions WHERE incident_id=? ORDER BY sequence_no")){
    s.setQueryTimeout(5);s.setObject(1,incident);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("additionId",r.getString(1));m.put("text",r.getString(2));m.put("recordedAt",NursingDb.iso(r,3));
     m.put("recordedByMe",a.actorId().equals(r.getObject(4,UUID.class)));out.add(m);
    }}
   }
   Map<String,Object> m=new LinkedHashMap<>();m.put("additions",out);return m;
  });
 }
 /**
  * Adds a note to a report the caller may read and that is not closed. Needs incident:report. It takes the same lock as the follow-up, so a report
  * cannot close in between.
  */
 public IncidentJdbc.Result add(TrustedAccessContext a,UUID command,UUID incident,String raw){
  NursingDb.need(a,"incident:report");
  if(command==null||incident==null)throw new Refused("invalid_request");
  String text=note(raw);
  return NursingDb.tx(connections.forActor(a),c->{
   readable(c,a,incident);
   lock(c,"incident:"+a.tenantId()+":"+a.facilityId()+":"+incident); // the same lock as the follow-up, so nothing slips in while it is closed
   try(PreparedStatement s=c.prepareStatement("SELECT addition_id,incident_id,body FROM incident_report_additions WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!incident.equals(r.getObject(2,UUID.class))||!text.equals(r.getString(3)))throw new Refused("command_id_reused");
     return new IncidentJdbc.Result(Map.of("additionId",r.getString(1)),true);
    }}
   }
   long next;
   try(PreparedStatement s=c.prepareStatement("SELECT EXISTS(SELECT 1 FROM incident_follow_up_events WHERE incident_id=? AND kind='CLOSE'),(SELECT COALESCE(max(sequence_no),0)+1 FROM incident_report_additions WHERE incident_id=?)")){
    s.setQueryTimeout(5);s.setObject(1,incident);s.setObject(2,incident);
    try(ResultSet r=s.executeQuery()){r.next();if(r.getBoolean(1))throw new Refused("already_decided");next=r.getLong(2);}
   }
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=c.prepareStatement("INSERT INTO incident_report_additions (tenant_id,facility_id,addition_id,incident_id,command_id,sequence_no,body,recorded_by,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?)")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,id);s.setObject(4,incident);s.setObject(5,command);
    s.setLong(6,next);s.setString(7,text);s.setObject(8,a.actorId());s.setString(9,authRef);s.executeUpdate();
   }
   NursingDb.outbox(c,a,"nursing_incident",incident,next,"nursing_incident.information_added",command,authRef,"\"addition\":"+next);
   return new IncidentJdbc.Result(Map.of("additionId",id.toString()),false);
  });
 }
 /** One line of 1 to 1000 characters. A separate method, because the transaction above may only use a value that is set once. */
 private static String note(String raw){
  try{return IncidentJdbc.text(raw,1000,true);}catch(Refused e){throw new Refused("invalid_note");}
 }
}
