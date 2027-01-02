package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * The OHN Health ID of a patient. OHN-02 issues it and OHN-03 keeps the national patient index; Medicuria keeps its own local record (M01) and stores the
 * Health ID only as an identity link of issuer OHN, approved by a second person. Medicuria never makes up a Health ID. Search, link and request are off
 * until the facility setting health_id_link is 1 and an OHN connection is active; without them, and when OHN is unreachable, care and registration go on
 * and the link is made later. No OHN call is made inside a database transaction.
 */
@Service
public class HealthIds {
 static final String S="medicuria_programmes.",ISSUER="OHN";
 private final Db db;private final OhnClient ohn;private final Governance g;
 public HealthIds(Db db,OhnClient ohn,Governance g){this.db=db;this.ohn=ohn;this.g=g;}

 private record On(Map<String,Object> connection,long timeout){}
 /** The connection to use; refused while the hospital has Health ID linking off or no active connection. */
 private On on(Actor a){
  return db.scoped(a,()->{
   var set=FacilitySettings.current(db);
   if(set.get("health_id_link")!=1)throw new Violation("health_id_off");
   var c=Governance.active(db);
   if(c==null)throw new Violation("not_configured");
   return new On(c,set.get("request_timeout_ms"));
  });
 }
 /** Tells "OHN cannot be reached" apart from "OHN does not know it" and "OHN refused". */
 private static Violation failure(OhnClient.Result r){
  if(r.kind()==OhnClient.Kind.TRANSIENT||r.kind()==OhnClient.Kind.UNKNOWN)return new Violation("ohn_unavailable");
  return new Violation(r.status()==404?"health_id_not_found":"ohn_refused",r.code()==null?List.of():List.of(r.code()));
 }
 private void trace(Actor a,String action,Map<String,Object> details){
  db.scoped(a,()->{db.audit(a,UUID.randomUUID(),"HEALTH_ID",UUID.randomUUID(),action,null,String.valueOf(details.get("outcome")),1,details);return 0;});
 }
 static String healthId(String v){
  String x=v==null?"":v.strip();
  if(!x.matches("(?i)HID-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))throw new Violation("invalid_field",List.of("healthId"));
  return "HID-"+x.substring(4).toLowerCase(Locale.ROOT);
 }

 // ---- search by Health ID (OHN-02 resolve). The answer proves the identifier is active at its issuer.
 public record Lookup(String healthId){}
 /** Asks OHN whether a Health ID exists. Nothing is linked. */
 public Map<String,Object> lookup(Actor a,Lookup q){
  a.require(Perm.IDENTITY_COMMAND);
  String hid=healthId(q.healthId());var o=on(a);
  var r=ohn.identity(a.facility(),o.connection(),"POST","/health-ids/resolve",canonical(Map.of("health_id",hid)),o.timeout());
  trace(a,"LOOKUP",m("outcome",r.kind().name()));
  if(r.kind()!=OhnClient.Kind.OK)throw failure(r);
  return m("healthId",hid,"issuer",ISSUER,"status",String.valueOf(r.body().get("status")),"ohnPatientRef",String.valueOf(r.body().get("patient_id")));
 }

 // ---- search by demographics (OHN-03 match). Candidates are uncertain by nature: a link needs the candidate's Health ID resolved and a second person.
 public record Demographics(String givenName,String familyName,LocalDate birthDate,String sexAtBirth,String localIdentifier){}
 /** Asks OHN for people who may be this patient. It gives candidates only; a person decides. */
 @SuppressWarnings("unchecked")
 public Map<String,Object> match(Actor a,Demographics q){
  a.require(Perm.IDENTITY_COMMAND);
  if(q.familyName()==null||q.familyName().isBlank()||q.birthDate()==null)throw new Violation("invalid_field",List.of("familyName"));
  text(q.familyName(),"familyName",1,200);if(q.givenName()!=null)text(q.givenName(),"givenName",0,200);
  if(q.sexAtBirth()!=null)oneOf(q.sexAtBirth(),"sexAtBirth","female","male"); // biological sex: two values only; absent when not given
  if(q.localIdentifier()!=null)code(q.localIdentifier(),"localIdentifier");
  var o=on(a);var c=o.connection();
  Map<String,Object> body=new TreeMap<>();
  body.put("jurisdiction_id",String.valueOf(c.get("jurisdictionRef")));body.put("source_facility",String.valueOf(c.get("ohnFacilityRef")));body.put("purpose","facility_registration");
  body.put("family_name",q.familyName().strip());body.put("birth_date",q.birthDate().toString());
  if(q.givenName()!=null&&!q.givenName().isBlank())body.put("given_name",q.givenName().strip());
  if(q.sexAtBirth()!=null)body.put("sex_at_birth",q.sexAtBirth());
  if(q.localIdentifier()!=null)body.put("local_identifier",q.localIdentifier());
  var r=ohn.identity(a.facility(),c,"POST","/mpi/match",canonical(body),o.timeout());
  trace(a,"MATCH",m("outcome",r.kind().name()));
  if(r.kind()!=OhnClient.Kind.OK)throw failure(r);
  var patient=r.body().get("patient") instanceof Map<?,?> p?(Map<String,Object>)p:Map.<String,Object>of();
  var candidates=r.body().get("candidates") instanceof List<?> l?l.stream().limit(20).toList():List.of();
  return m("ohnPatientRef",String.valueOf(patient.get("id")),"candidates",candidates,"certain",false);
 }

 /** A link typed by hand may name another issuer (a national document), never the Health ID: that number comes from OHN, through link() or a request. */
 static Governance.LinkRequest notTyped(Governance.LinkRequest q){
  String issuer=q.issuer()==null?"":q.issuer().strip().toUpperCase(Locale.ROOT),number=q.externalIdentifier()==null?"":q.externalIdentifier().strip().toUpperCase(Locale.ROOT);
  if(issuer.matches("OHN([^A-Z0-9].*)?")||number.startsWith("HID-"))throw new Violation("health_id_from_ohn");
  return q;
 }
 // ---- link a Health ID to a local patient: OHN confirms it first, then the existing two-person identity link records it.
 public record LinkRequest(UUID patientRef,String healthId,String candidateRef,String reason){}
 /** Proposes to link a Health ID that OHN has confirmed as active. Another person approves it. */
 public Reply link(Actor a,UUID cmd,LinkRequest q){
  a.require(Perm.IDENTITY_COMMAND);
  need(q.patientRef(),"patientRef");reason(q.reason());
  var found=lookup(a,new Lookup(q.healthId()));
  if(!"active".equals(found.get("status")))throw new Violation("health_id_not_found");
  return g.proposeLink(a,cmd,new Governance.LinkRequest(q.patientRef(),ISSUER,(String)found.get("healthId"),"ISSUER_CONFIRMED",q.candidateRef(),
   List.of("ohn-resolve:"+found.get("ohnPatientRef")),q.reason()));
 }

 // ---- Health ID links for a list of patients (reception list, patient card). Issuing a number only PROPOSES the link; a second person decides it, so
 // the state comes from the link itself: LINKED (also while its removal is only proposed) or PROPOSED. Inside the caller's cell and facility
 // (row-level security through db.scoped). Read-only like requests(): no audit. Refs arrive as one comma list of 1..100 UUIDs.
 static final int MAX_REFS=100;
 /** The Health IDs linked to these patients, a link still waiting for approval included. */
 public Map<String,Object> issuedLinks(Actor a,String refs){
  // The registration desk reads with its own narrow right, and only while the hospital's setting is on. With the setting off its answer is empty and
  // says so ("shown":false), so the page shows a dash and never "not linked"; a person with neither right is refused.
  boolean full=a.has(Perm.IDENTITY_READ);
  if(!full)a.require(Perm.HEALTH_ID_READ);
  var ids=refs(refs);
  return db.scoped(a,()->!full&&FacilitySettings.current(db).get(FacilitySettings.RECEPTION_READS_HEALTH_ID)!=1?m("items",List.of(),"shown",false):m("shown",true,"items",db.rows("SELECT patient_ref AS \"patientRef\",external_identifier AS \"healthId\",CASE WHEN status='PROPOSED' THEN 'PROPOSED' ELSE 'LINKED' END AS \"status\",COALESCE(decided_at,created_at) AS \"linkedAt\" FROM "+S+"identity_links"
   +" WHERE issuer=? AND status IN('PROPOSED','LINKED','UNLINK_PROPOSED') AND patient_ref=ANY(?::uuid[]) ORDER BY patient_ref",ISSUER,(Object)ids.stream().map(UUID::toString).toArray(String[]::new))));
 }
 /** Parses the comma list; a blank, malformed or over-long list is refused (422 invalid_patient_ref). Duplicates collapse. */
 static List<UUID> refs(String csv){
  if(csv==null||csv.isBlank())throw new Violation("invalid_patient_ref");
  var out=new LinkedHashSet<UUID>();
  for(String p:csv.split(",",-1)){
   try{out.add(UUID.fromString(p.trim()));}catch(IllegalArgumentException e){throw new Violation("invalid_patient_ref");}
  }
  if(out.size()>MAX_REFS)throw new Violation("invalid_patient_ref");
  return List.copyOf(out);
 }

 // ---- request a new Health ID from OHN when the patient has none. It waits while OHN is unreachable.
 public record IssueRequest(UUID patientRef,UUID ohnIdentityRef,UUID proofingCaseRef,String language,String reason){}
 public Map<String,Object> requests(Actor a,UUID patient){
  a.require(Perm.IDENTITY_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"health_id_requests WHERE (?::uuid IS NULL OR patient_ref=?) ORDER BY created_at DESC LIMIT 100",patient,patient)));
 }
 /** Asks OHN to issue a Health ID; the worker sends the request. Medicuria never makes one itself. Refused when the patient has one or a request is open. */
 public Reply request(Actor a,UUID cmd,IssueRequest q){
  a.require(Perm.IDENTITY_COMMAND);
  need(q.patientRef(),"patientRef");need(q.ohnIdentityRef(),"ohnIdentityRef");need(q.proofingCaseRef(),"proofingCaseRef");
  if(q.language()==null||!q.language().matches("[a-z]{2}(-[A-Z]{2})?"))throw new Violation("invalid_field",List.of("language"));
  String why=reason(q.reason());
  return db.command(a,cmd,"HEALTH_ID_REQUEST",q,()->{
   if(FacilitySettings.current(db).get("health_id_link")!=1)throw new Violation("health_id_off");
   if(!db.rows("SELECT id FROM "+S+"identity_links WHERE patient_ref=? AND issuer=? AND status IN('PROPOSED','LINKED','UNLINK_PROPOSED')",q.patientRef(),ISSUER).isEmpty())throw new Violation("health_id_already_linked");
   if(!db.rows("SELECT id FROM "+S+"health_id_requests WHERE patient_ref=? AND status='PENDING'",q.patientRef()).isEmpty())throw new Violation("request_pending");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"health_id_requests(id,cell_id,facility_id,patient_ref,ohn_identity_ref,proofing_case_ref,language,status,requested_by,reason) VALUES(?,?,?,?,?,?,?,'PENDING',?,?)",
    id,a.cell(),a.facility(),q.patientRef(),q.ohnIdentityRef(),q.proofingCaseRef(),q.language(),a.id(),why);
   db.jdbc.update("INSERT INTO "+S+"worker_scopes VALUES(?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility());
   db.audit(a,cmd,"HEALTH_ID_REQUEST",id,"REQUESTED",null,"PENDING",1,m("patient",q.patientRef().toString()));
   return new Reply(201,db.one("SELECT * FROM "+S+"health_id_requests WHERE id=?",id));
  });
 }
 /**
  * Worker pass: sends waiting requests. The request id is the idempotency key at OHN, so a lost answer never issues two Health IDs. An issued Health ID
  * becomes a PROPOSED link in the name of the person who asked; another person approves it.
  */
 public int sendRequests(Actor worker){
  Map<String,Object> c;long timeout;
  try{var o=on(worker);c=o.connection();timeout=o.timeout();}catch(Violation v){return 0;}
  var due=db.scoped(worker,()->db.rows("SELECT * FROM "+S+"health_id_requests WHERE status='PENDING' ORDER BY created_at LIMIT 10"));
  int issued=0;
  for(var q:due){
   Map<String,Object> body=new TreeMap<>();
   body.put("jurisdiction_id",String.valueOf(c.get("jurisdictionRef")));body.put("patient_identity_ref",String.valueOf(q.get("ohnIdentityRef")));
   body.put("proofing_case_id",String.valueOf(q.get("proofingCaseRef")));body.put("registration_channel","facility:"+c.get("ohnFacilityRef"));
   body.put("language",q.get("language"));body.put("idempotency_key",String.valueOf(q.get("id")));
   var r=ohn.identity(worker.facility(),c,"POST","/patients",canonical(body),timeout);
   long v=((Number)q.get("version")).longValue();UUID id=(UUID)q.get("id");
   String hid=r.kind()==OhnClient.Kind.OK&&r.body().get("health_id") instanceof String h?h:null;
   if(hid!=null)try{hid=healthId(hid);}catch(Violation bad){hid=null;}
   final String got=hid;
   db.scoped(worker,()->{
    var now=db.one("SELECT * FROM "+S+"health_id_requests WHERE id=? FOR UPDATE",id);
    if(!"PENDING".equals(now.get("status"))||((Number)now.get("version")).longValue()!=v)return 0;
    if(got!=null){
     UUID link=UUID.randomUUID(),by=(UUID)q.get("requestedBy");
     db.jdbc.update("INSERT INTO "+S+"identity_links(id,cell_id,facility_id,patient_ref,issuer,external_identifier,assurance,candidate_ref,evidence_refs,reason,status,proposed_by) VALUES(?,?,?,?,?,?,'ISSUER_CONFIRMED',NULL,?,?,'PROPOSED',?)",
      link,worker.cell(),worker.facility(),q.get("patientRef"),ISSUER,got,new String[]{"ohn-issued:"+id},"Health ID issued by OHN on request",by);
     db.jdbc.update("UPDATE "+S+"health_id_requests SET status='ISSUED',health_id=?,link_id=?,attempts=attempts+1,last_code=NULL,updated_at=clock_timestamp(),version=version+1 WHERE id=?",got,link,id);
     db.audit(worker,UUID.randomUUID(),"HEALTH_ID_REQUEST",id,"ISSUED","PENDING","ISSUED",v+1,m("link",link.toString()));
     db.audit(worker,UUID.randomUUID(),"IDENTITY_LINK",link,"PROPOSED",null,"PROPOSED",1,m("issuer",ISSUER,"assurance","ISSUER_CONFIRMED"));
    }else if(r.kind()==OhnClient.Kind.REJECTED||r.kind()==OhnClient.Kind.OK){
     String why=r.kind()==OhnClient.Kind.OK?"malformed_answer":r.code()==null?"ohn_refused":r.code();
     db.jdbc.update("UPDATE "+S+"health_id_requests SET status='FAILED',attempts=attempts+1,last_code=?,updated_at=clock_timestamp(),version=version+1 WHERE id=?",why,id);
     db.audit(worker,UUID.randomUUID(),"HEALTH_ID_REQUEST",id,"FAILED","PENDING","FAILED",v+1,m("code",why));
    }else db.jdbc.update("UPDATE "+S+"health_id_requests SET attempts=attempts+1,last_code=?,updated_at=clock_timestamp(),version=version+1 WHERE id=?",r.code()==null?"ohn_unavailable":r.code(),id);
    return 0;
   });
   if(got!=null)issued++;
  }
  return issued;
 }
}
