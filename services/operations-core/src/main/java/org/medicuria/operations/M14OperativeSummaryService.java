package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * The operative summary of print P13: the server writes the exact text from the recorded case, stores it in versions (V182), and only the responsible
 * surgeon of that case can sign it natively (V181). Nothing clinical is added here: every line repeats what the theatre team recorded.
 */
@Service
public final class M14OperativeSummaryService {
 public record PrepareRequest(String language,String amendment,Long expectedVersion,UUID commandId){}
 public record SignRequest(long summaryVersion,String contentDigest,String attestation,UUID commandId){}
 private static final String BODY="SELECT body_text FROM medicuria_operations.m14_operative_summaries WHERE cell_id=? AND facility_id=? AND case_id=? AND content_digest=? LIMIT 1";
 private final OperationsStore store;private final JdbcTemplate jdbc;private final M14Service theatre;private final NativeSigningService signing;
 public M14OperativeSummaryService(OperationsStore store,JdbcTemplate jdbc,M14Service theatre,NativeSigningService signing){
  this.store=store;this.jdbc=jdbc;this.theatre=theatre;this.signing=signing;
 }
 private List<Map<String,Object>> versions(Actor a,UUID id){
  return jdbc.queryForList("SELECT summary_version,language,amendment,body_text,content_digest,prepared_by,prepared_at FROM medicuria_operations.m14_operative_summaries "+
   "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY summary_version",a.cell(),a.facility(),id);
 }
 /** The current summary, its signatures and what the viewer may do with it. Needs m14:read. */
 public Map<String,Object> read(Actor a,UUID id){
  a.require("m14:read");
  return store.scoped(a,()->{
   var theatreCase=theatre.lockCase(a,id,false);var all=versions(a,id);
   var out=new LinkedHashMap<String,Object>();
   out.put("caseId",id.toString());out.put("surgeonId",theatreCase.get("surgeon_id").toString());
   out.put("mine",a.actor().equals(theatreCase.get("surgeon_id"))&&a.permissions().contains("m14:sign"));
   out.put("canPrepare",a.permissions().contains("m14:intraop")||a.permissions().contains("m14:sign"));
   out.put("current",all.isEmpty()?null:view(all.getLast()));
   out.put("signatures",signing.verified(a,NativeSigningService.OPERATIVE,id,BODY));
   return out;
  });
 }
 private static Map<String,Object> view(Map<String,Object> r){
  var v=new LinkedHashMap<String,Object>();
  v.put("version",r.get("summary_version"));v.put("language",r.get("language"));v.put("amendment",r.get("amendment"));v.put("text",r.get("body_text"));
  v.put("contentDigest",r.get("content_digest"));v.put("preparedBy",r.get("prepared_by").toString());v.put("preparedAt",((java.sql.Timestamp)r.get("prepared_at")).toInstant().toString());
  return v;
 }
 /** Version 1 repeats the record. Every later version repeats it again and adds the stated amendment; the earlier versions and signatures stay. */
 public Map<String,Object> prepare(Actor a,UUID id,PrepareRequest req){
  if(!a.permissions().contains("m14:sign"))a.require("m14:intraop");
  if(req==null||req.commandId()==null||req.language()==null||!req.language().matches("en|fr")||req.expectedVersion()==null||req.expectedVersion()<0)throw new WorkflowViolation("invalid_summary");
  String amendment=req.amendment()==null||req.amendment().isBlank()?null:req.amendment().strip();
  if((req.expectedVersion()==0)!=(amendment==null)||amendment!=null&&(amendment.length()>2000||amendment.chars().anyMatch(c->c<32&&c!='\n')))throw new WorkflowViolation("invalid_amendment");
  var request=new TreeMap<String,Object>(Map.of("case",id.toString(),"language",req.language(),"v",req.expectedVersion()));
  if(amendment!=null)request.put("amendment",amendment);
  String command=req.commandId().toString();
  return theatre.cmd(a,command,"OPERATIVE_SUMMARY",request,()->{
   theatre.lockCase(a,id,true);var all=versions(a,id);
   if(all.size()!=req.expectedVersion())throw new WorkflowViolation("stale_version");
   long version=all.size()+1L;
   var amendments=new ArrayList<String>();
   for(var v:all)if(v.get("amendment")!=null)amendments.add((String)v.get("amendment"));
   if(amendment!=null)amendments.add(amendment);
   String text=text(a,id,version,"fr".equals(req.language()),amendments),digest=store.sha(text);
   jdbc.update("INSERT INTO medicuria_operations.m14_operative_summaries(cell_id,facility_id,case_id,summary_version,language,amendment,body_text,content_digest,prepared_by) VALUES(?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,version,req.language(),amendment,text,digest,a.actor());
   theatre.audit(a,command,id,null,"OPERATIVE_SUMMARY_PREPARED",null,null,version,Map.of("digest",digest,"version",version));
   return view(versions(a,id).getLast());
  });
 }
 private static String t(Object v){return v==null?"-":v instanceof java.sql.Timestamp x?x.toInstant().toString():String.valueOf(v);}
 private void section(StringBuilder b,String title,List<Map<String,Object>> rows,String...columns){
  b.append('\n').append(title).append('\n');
  if(rows.isEmpty())b.append("-\n");
  for(var r:rows){
   var parts=new ArrayList<String>();
   for(String c:columns)if(r.get(c)!=null)parts.add(t(r.get(c)));
   b.append("- ").append(String.join(" | ",parts)).append('\n');
  }
 }
 /** The text of one version, in French or English, built only from recorded rows. Refused while the outcome is not recorded. */
 private String text(Actor a,UUID id,long version,boolean fr,List<String> amendments){
  Object[] k={a.cell(),a.facility(),id};String w=" WHERE cell_id=? AND facility_id=? AND case_id=? ";
  var c=theatre.lockCase(a,id,false);
  var outcome=jdbc.queryForList("SELECT completed_at,summary,recorded_by FROM medicuria_operations.m14_operative_outcomes"+w,k);
  if(outcome.isEmpty())throw new WorkflowViolation("m14_summary_outcome_missing");
  var o=outcome.getFirst();
  var started=jdbc.queryForList("SELECT occurred_at FROM medicuria_operations.m14_audit_events"+w+"AND action='PROCEDURE_STARTED' ORDER BY occurred_at LIMIT 1",k);
  var b=new StringBuilder();
  b.append(fr?"Compte rendu opératoire":"Operative summary").append('\n');
  b.append(fr?"Intervention : ":"Case: ").append(id).append('\n').append("Version: ").append(version).append('\n');
  b.append(fr?"Référence patient : ":"Patient reference: ").append(c.get("patient_ref")).append('\n');
  b.append(fr?"Acte : ":"Procedure: ").append(c.get("procedure_code")).append(" | ").append(c.get("laterality")).append('\n');
  b.append(fr?"Chirurgien responsable : ":"Responsible surgeon: ").append(c.get("surgeon_id")).append('\n');
  b.append(fr?"Début : ":"Start: ").append(started.isEmpty()?"-":t(started.getFirst().get("occurred_at"))).append('\n');
  b.append(fr?"Fin : ":"End: ").append(t(o.get("completed_at"))).append('\n');
  b.append('\n').append(fr?"Résultat enregistré":"Recorded outcome").append('\n').append(o.get("summary")).append('\n');
  String events="SELECT event_kind,staff_id,item_code,text_value,note,count_before,count_after FROM medicuria_operations.m14_intraop_events"+w+"AND event_kind=? ORDER BY recorded_at,event_id";
  section(b,fr?"Équipe":"Team",jdbc.queryForList(events,a.cell(),a.facility(),id,"TEAM_MEMBER"),"text_value","staff_id");
  section(b,fr?"Événements":"Events",jdbc.queryForList(events,a.cell(),a.facility(),id,"EVENT"),"text_value","note");
  section(b,fr?"Prélèvements":"Specimens",jdbc.queryForList(events,a.cell(),a.facility(),id,"SPECIMEN"),"text_value","note");
  section(b,fr?"Comptages (avant | après)":"Counts (before | after)",jdbc.queryForList(events,a.cell(),a.facility(),id,"COUNT"),"item_code","count_before","count_after","note");
  section(b,fr?"Anesthésie (entrées non corrigées)":"Anaesthesia (entries not corrected)",jdbc.queryForList("SELECT field_code,value_text,observed_at FROM medicuria_operations.m14_anaesthesia_entries e"+w+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_anaesthesia_entries x WHERE x.corrects_entry_id=e.entry_id) ORDER BY observed_at,entry_id",k),"field_code","value_text","observed_at");
  for(int i=0;i<amendments.size();i++)b.append('\n').append(fr?"Modification, version ":"Amendment, version ").append(i+2).append('\n').append(amendments.get(i)).append('\n');
  return b.toString();
 }
 /**
  * Signs the current version. Needs m14:sign and the responsible surgeon of the case. Refuses an older version and a text whose digest differs
  * from what the surgeon read. A repeated command returns the same signature.
  */
 public Map<String,Object> sign(Actor a,UUID id,SignRequest req){
  a.require("m14:sign");
  if(req==null||req.commandId()==null||req.summaryVersion()<1||req.contentDigest()==null||!req.contentDigest().matches("[a-f0-9]{64}")||req.attestation()==null)throw new WorkflowViolation("invalid_signing_request");
  return store.scoped(a,()->{
   var theatreCase=theatre.lockCase(a,id,true);UUID signature=NativeSigningService.signatureId(a,req.commandId());
   if(!signing.recorded(signature,id,"AUTHOR",req.contentDigest())){
    if(!a.actor().equals(theatreCase.get("surgeon_id")))throw new WorkflowViolation("responsible_surgeon_required");
    var all=versions(a,id);
    if(all.size()!=req.summaryVersion())throw new WorkflowViolation("stale_version");
    var current=all.getLast();
    if(!req.contentDigest().equals(store.sha((String)current.get("body_text")))||!req.contentDigest().equals(current.get("content_digest")))throw new WorkflowViolation("document_content_changed");
    signing.sign(a,NativeSigningService.OPERATIVE,id,null,req.summaryVersion(),"AUTHOR",req.contentDigest(),req.attestation(),req.commandId());
    theatre.audit(a,req.commandId().toString(),id,null,"OPERATIVE_SUMMARY_SIGNED",null,null,req.summaryVersion(),Map.of("digest",req.contentDigest(),"signature",signature.toString()));
   }
   return Map.of("caseId",id.toString(),"version",req.summaryVersion(),"contentDigest",req.contentDigest(),"signatureId",signature.toString());
  });
 }
}
