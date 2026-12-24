package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * M01 merges and merge reversals told to OHN, and OHN-04 decisions on them (OHN_CONTRACT.md section 2.2).
 * <p>The M01 outbox relay of the clinical service hands over each approved merge (patient.merged) and each approved reversal (patient.unmerged), with the
 * outbox event id as the Idempotency-Key. When both patients hold a LINKED OHN Health ID, a merge notice is queued in the exchange outbox in the same
 * transaction; otherwise the hand-over is recorded as not applicable and nothing leaves. A reversal is told only for a pair whose merge was told. The
 * notice reference is a name-based UUID of the facility and the two patients, so local patient numbers never travel; a merge, its reversal and a later
 * merge of the same pair are versions 1, 2 and 3 of one record at OHN.
 * <p>A decision of the national MPI (identity.merge.decided.v1) never changes a link by itself. An accepted merge proposes the unlink of the retired Health ID
 * from the merged-away patient; an accepted reversal proposes the retired Health ID again for the restored patient. A second person approves or rejects
 * that proposal through the existing identity link decision. A declined notice changes nothing here.
 */
@Service
public class IdentityMerges {
 static final String S="medicuria_programmes.",NOTICE="identity.merge.notified.v1",DECIDED="identity.merge.decided.v1",ISSUER="OHN";
 private final Db db;private final Exchange exchange;
 public IdentityMerges(Db db,Exchange exchange){this.db=db;this.exchange=exchange;}

 /** What the M01 relay hands over. kind: MERGED or UNMERGED; source is the patient merged away (and restored by a reversal), target the one kept. */
 public record Handover(String kind,UUID sourcePatientRef,UUID targetPatientRef,Instant occurredAt,Boolean synthetic){}

 static String noticeRef(UUID cell,UUID facility,UUID source,UUID target){
  return "m01-merge:"+UUID.nameUUIDFromBytes(("medicuria-m01-merge|"+cell+"|"+facility+"|"+source+"|"+target).getBytes(StandardCharsets.UTF_8));
 }
 private Map<String,Object> linked(UUID patient){
  var l=db.rows("SELECT * FROM "+S+"identity_links WHERE patient_ref=? AND issuer=? AND status='LINKED'",patient,ISSUER);
  return l.isEmpty()?null:l.getFirst();
 }

 /**
  * Takes a merge, or its reversal, from the patient registry and tells OHN when both records have a linked Health ID. Otherwise the reason for not
  * telling is kept.
  */
 public Reply handover(Actor a,UUID cmd,Handover q){
  a.require(Perm.OUTBOX_COMMAND);
  oneOf(q.kind(),"kind","MERGED","UNMERGED");need(q.sourcePatientRef(),"sourcePatientRef");need(q.targetPatientRef(),"targetPatientRef");need(q.occurredAt(),"occurredAt");need(q.synthetic(),"synthetic");
  if(q.sourcePatientRef().equals(q.targetPatientRef()))throw new Violation("invalid_field",List.of("targetPatientRef"));
  boolean merge="MERGED".equals(q.kind());
  return db.command(a,cmd,"OHN_MERGE_NOTICE",q,()->{
   var known=db.rows("SELECT * FROM "+S+"ohn_merge_notices WHERE source_event_id=?",cmd);
   if(!known.isEmpty())return new Reply(200,known.getFirst());
   String ref=noticeRef(a.cell(),a.facility(),q.sourcePatientRef(),q.targetPatientRef());
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,46))::text",ref);
   var before=db.rows("SELECT * FROM "+S+"ohn_merge_notices WHERE notice_ref=? AND notice_version IS NOT NULL ORDER BY notice_version DESC LIMIT 1",ref);
   var last=before.isEmpty()?null:before.getFirst();
   String survivor=null,retired=null,skip=null;
   if(merge){
    var s=linked(q.targetPatientRef()); var r=linked(q.sourcePatientRef());
    if(s==null||r==null)skip="health_id_not_linked";
    else if(last!=null&&"MERGE".equals(last.get("kind")))skip="merge_already_told";
    else{survivor=(String)s.get("externalIdentifier");retired=(String)r.get("externalIdentifier");}
    if(skip==null&&survivor.equals(retired))skip="same_health_id";
   }else{
    // A reversal is told only for a pair whose last told change was a merge; it names the Health IDs that merge named.
    if(last==null||!"MERGE".equals(last.get("kind")))skip="merge_not_told";
    else{survivor=(String)last.get("survivorHealthId");retired=(String)last.get("retiredHealthId");}
   }
   UUID id=UUID.randomUUID();
   if(skip!=null){
    db.jdbc.update("INSERT INTO "+S+"ohn_merge_notices(id,cell_id,facility_id,source_event_id,kind,source_patient_ref,target_patient_ref,notice_ref,status,skip_reason,occurred_at) VALUES(?,?,?,?,?,?,?,?,'NOT_APPLICABLE',?,?)",
     id,a.cell(),a.facility(),cmd,merge?"MERGE":"REVERSAL",q.sourcePatientRef(),q.targetPatientRef(),ref,skip,java.sql.Timestamp.from(q.occurredAt()));
    db.audit(a,cmd,"OHN_MERGE_NOTICE",id,"NOT_APPLICABLE",null,"NOT_APPLICABLE",1,m("reason",skip));
    return new Reply(200,db.one("SELECT * FROM "+S+"ohn_merge_notices WHERE id=?",id));
   }
   int version=last==null?1:((Number)last.get("noticeVersion")).intValue()+1;
   UUID event=UUID.randomUUID();
   Map<String,Object> payload=new TreeMap<>(Map.of("kind",merge?"merge":"reversal","survivor_health_id",survivor,"retired_health_id",retired));
   exchange.enqueue(a,cmd,new Exchange.Event(event,NOTICE,"1.0.0","M01",ref,"patient_merge",ref,version,last==null?null:(UUID)last.get("messageEventId"),version==1?"upsert":"correct",
    q.occurredAt(),db.clock.instant(),UUID.nameUUIDFromBytes(ref.getBytes(StandardCharsets.UTF_8)),null,q.synthetic(),null,null,null,payload));
   db.jdbc.update("INSERT INTO "+S+"ohn_merge_notices(id,cell_id,facility_id,source_event_id,kind,source_patient_ref,target_patient_ref,notice_ref,notice_version,survivor_health_id,retired_health_id,message_event_id,status,occurred_at) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'SENT',?)",id,a.cell(),a.facility(),cmd,merge?"MERGE":"REVERSAL",q.sourcePatientRef(),q.targetPatientRef(),ref,version,survivor,retired,event,java.sql.Timestamp.from(q.occurredAt()));
   db.audit(a,cmd,"OHN_MERGE_NOTICE",id,"SENT",null,"SENT",1,m("noticeVersion",version,"message",event.toString()));
   return new Reply(201,db.one("SELECT * FROM "+S+"ohn_merge_notices WHERE id=?",id));
  });
 }

 /** The merge and reversal notices for the exchange, those that did not apply included with their reason. */
 public Map<String,Object> notices(Actor a,UUID patient){
  a.require(Perm.IDENTITY_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT id,source_event_id,kind,source_patient_ref,target_patient_ref,notice_ref,notice_version,message_event_id,status,skip_reason,decision,decision_message_ref,link_change_ref,link_change,occurred_at,created_at,updated_at,version FROM "+S+
   "ohn_merge_notices WHERE (?::uuid IS NULL OR source_patient_ref=? OR target_patient_ref=?) ORDER BY created_at DESC LIMIT 200",patient,patient,patient)));
 }

 /**
  * Worker pass: each routed OHN-04 decision becomes the matching proposed link change, in one transaction with its inbox state (APPLIED, the notice as the
  * owner record) and its acknowledgement. A decision for a notice this facility never sent, or for another version, is refused.
  */
 @SuppressWarnings("unchecked")
 public int applyDecisions(Actor worker){
  var due=db.scoped(worker,()->db.rows("SELECT id FROM "+S+"inbox_messages WHERE dataset=? AND state='ROUTED' ORDER BY received_at LIMIT 50",DECIDED));
  int n=0;
  for(var d:due){
   UUID msg=(UUID)d.get("id");
   n+=db.scoped(worker,()->{
    var r=db.one("SELECT * FROM "+S+"inbox_messages WHERE id=? FOR UPDATE",msg);
    if(!"ROUTED".equals(r.get("state")))return 0;
    var env=r.get("envelope") instanceof Map<?,?> e?(Map<String,Object>)e:(Map<String,Object>)db.decode(String.valueOf(r.get("envelope")));
    var p=(Map<String,Object>)env.get("payload");
    String ref=String.valueOf(p.get("notice_ref")),decision=String.valueOf(p.get("decision")),kind=String.valueOf(p.get("kind"));
    int version=p.get("notice_version") instanceof Number x?x.intValue():-1;
    var found=db.rows("SELECT * FROM "+S+"ohn_merge_notices WHERE notice_ref=? AND notice_version=? FOR UPDATE",ref,version);
    String refuse=found.isEmpty()?"unknown_notice":!"SENT".equals(found.getFirst().get("status"))?"already_decided":!Set.of("accepted","declined").contains(decision)?"unknown_decision"
     :!(("MERGE".equals(found.getFirst().get("kind"))&&"merge".equals(kind))||("REVERSAL".equals(found.getFirst().get("kind"))&&"reversal".equals(kind)))?"kind_mismatch"
     :!String.valueOf(p.get("retired_health_id")).equals(found.getFirst().get("retiredHealthId"))||!String.valueOf(p.get("survivor_health_id")).equals(found.getFirst().get("survivorHealthId"))?"health_id_mismatch":null;
    var c=Governance.active(db);
    if(refuse!=null){
     settle(worker,r,"REFUSED",null,"OHN-04 decision refused: "+refuse,c);
     return 0;
    }
    var notice=found.getFirst();UUID nid=(UUID)notice.get("id");
    String change="NONE";UUID changed=null;
    if("accepted".equals(decision)){
     String retired=(String)notice.get("retiredHealthId");UUID source=(UUID)notice.get("sourcePatientRef");
     if("MERGE".equals(notice.get("kind"))){
      var l=db.rows("SELECT * FROM "+S+"identity_links WHERE patient_ref=? AND issuer=? AND external_identifier=? AND status='LINKED' FOR UPDATE",source,ISSUER,retired);
      if(!l.isEmpty()){
       changed=(UUID)l.getFirst().get("id");change="UNLINK_PROPOSED";
       db.jdbc.update("UPDATE "+S+"identity_links SET status='UNLINK_PROPOSED',proposed_by=?,decided_by=NULL,reason=?,version=version+1 WHERE id=?",worker.id(),"OHN-04 accepted the merge; the Health ID was retired nationally",changed);
       db.audit(worker,UUID.randomUUID(),"IDENTITY_LINK",changed,"UNLINK_PROPOSED","LINKED","UNLINK_PROPOSED",((Number)l.getFirst().get("version")).longValue()+1,m("issuer",ISSUER,"notice",nid.toString()));
      }
     }else if(db.rows("SELECT id FROM "+S+"identity_links WHERE issuer=? AND status IN('PROPOSED','LINKED','UNLINK_PROPOSED') AND (patient_ref=? OR external_identifier=?)",ISSUER,source,retired).isEmpty()){
      changed=UUID.randomUUID();change="LINK_PROPOSED";
      db.jdbc.update("INSERT INTO "+S+"identity_links(id,cell_id,facility_id,patient_ref,issuer,external_identifier,assurance,candidate_ref,evidence_refs,reason,status,proposed_by) VALUES(?,?,?,?,?,?,'ISSUER_CONFIRMED',NULL,?,?,'PROPOSED',?)",
       changed,worker.cell(),worker.facility(),source,ISSUER,retired,new String[]{"ohn-merge-decision:"+msg},"OHN-04 accepted the reversal; the Health ID belongs to the restored patient",worker.id());
      db.audit(worker,UUID.randomUUID(),"IDENTITY_LINK",changed,"PROPOSED",null,"PROPOSED",1,m("issuer",ISSUER,"assurance","ISSUER_CONFIRMED","notice",nid.toString()));
     }
    }
    db.jdbc.update("UPDATE "+S+"ohn_merge_notices SET status='DECIDED',decision=?,decision_message_ref=?,link_change=?,link_change_ref=?,updated_at=clock_timestamp(),version=version+1 WHERE id=?",
     decision.toUpperCase(Locale.ROOT),msg,change,changed,nid);
    db.audit(worker,UUID.randomUUID(),"OHN_MERGE_NOTICE",nid,"DECIDED","SENT","DECIDED",((Number)notice.get("version")).longValue()+1,m("decision",decision,"linkChange",change));
    settle(worker,r,"APPLIED",nid,"OHN-04 "+decision+" the "+kind+"; link change: "+change.toLowerCase(Locale.ROOT),c);
    return 1;
   });
  }
  return n;
 }
 /** Writes the decision on an incoming message and lets it be acknowledged. */
 private void settle(Actor worker,Map<String,Object> r,String state,UUID owner,String why,Map<String,Object> c){
  db.jdbc.update("UPDATE "+S+"inbox_messages SET state=?,decided_by=?,owner_record_ref=?,reason=?,decided_at=clock_timestamp(),ack_state=CASE WHEN ? THEN 'PENDING' ELSE ack_state END,version=version+1 WHERE id=?",
   state,worker.id(),owner==null?null:owner.toString(),why.length()>300?why.substring(0,300):why,c==null||exchange.ohnCanReconcile(c),r.get("id"));
  db.audit(worker,UUID.randomUUID(),"FEEDBACK",(UUID)r.get("id"),state,"ROUTED",state,((Number)r.get("version")).longValue()+1,m("owner","M01"));
 }
}
