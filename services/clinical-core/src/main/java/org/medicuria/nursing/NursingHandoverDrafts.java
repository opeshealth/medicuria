package org.medicuria.nursing;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 handover draft (V1175; 2-doctor.html "Write handover", Save draft): the handover the signed-in person is still writing. One draft per
 * person, kept on the server because patient text must never go to browser storage. Only the author can read or write it (row-level security).
 * Nothing is handed over by a draft. Each save states the revision it saw, so a second window cannot silently overwrite the first; a retry with
 * the same command id replays. Every change writes its audit row and outbox event in the same transaction (NursingDb.outbox), without the text.
 */
public final class NursingHandoverDrafts {
 public record Saved(long revision,Instant savedAt,boolean replayed){}
 private static final Set<String> HEAD=Set.of("wardId","receiverId","shiftLabel","generalMessage","patients");
 private static final Set<String> PATIENT=Set.of("encounterId","patientId","include","stability","situation","background","assessment","recommendation","todos","waitingFor");
 private static final String UUID_SHAPE="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private final NursingDb.Open connections;private final String authRef;
 public NursingHandoverDrafts(NursingDb.Open connections,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);
 }

 private static void text(Map<?,?> m,String key,int max){
  Object v=m.get(key);
  if(v!=null&&(!(v instanceof String s)||s.length()>max||s.chars().anyMatch(ch->ch<0x20&&ch!='\n'&&ch!='\r'&&ch!='\t')))throw new Refused("invalid_handover");
 }
 private static void id(Map<?,?> m,String key,boolean required){
  Object v=m.get(key);
  if(v==null?required:!(v instanceof String s)||!s.matches(UUID_SHAPE))throw new Refused("invalid_handover");
 }
 /** A draft may be incomplete, but it holds only the fields of the drawn form, each within the limit the handover itself has. */
 static void check(Map<String,Object> content){
  if(!HEAD.containsAll(content.keySet()))throw new Refused("invalid_handover");
  id(content,"wardId",false);id(content,"receiverId",false);text(content,"shiftLabel",80);text(content,"generalMessage",1000);
  Object list=content.get("patients");
  if(list==null)return;
  if(!(list instanceof List<?> patients)||patients.size()>100)throw new Refused("invalid_handover");
  Set<Object> seen=new HashSet<>();
  for(Object o:patients){
   if(!(o instanceof Map<?,?> p)||!PATIENT.containsAll(p.keySet()))throw new Refused("invalid_handover");
   id(p,"encounterId",true);id(p,"patientId",true);
   if(!seen.add(p.get("encounterId"))||!(p.get("include") instanceof Boolean))throw new Refused("invalid_handover");
   if(p.get("stability")!=null&&!Set.of("STABLE","WATCH","UNSTABLE").contains(p.get("stability")))throw new Refused("invalid_handover");
   for(String k:List.of("situation","background","assessment","recommendation","todos"))text(p,k,1000);
   text(p,"waitingFor",500);
  }
 }

 /** The caller's own draft: {revision, savedAt, content}. content is null when there is none (never written, or already sent). */
 public Map<String,Object> mine(TrustedAccessContext a){
  NursingDb.need(a,"nursing_handover:submit");
  return NursingDb.inTx(connections,c->{
   Map<String,Object> m=new LinkedHashMap<>();
   try(PreparedStatement s=c.prepareStatement("SELECT revision,saved_at,content::text FROM nursing_handover_drafts WHERE author_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.actorId());
    try(ResultSet r=s.executeQuery()){
     boolean found=r.next();String json=found?r.getString(3):null;
     m.put("revision",found?r.getLong(1):0L);m.put("savedAt",json==null?null:NursingDb.iso(r,2));
     // jsonb adds spaces, so the stored text may be longer than the body limit it was sent under
     m.put("content",json==null?null:NursingJson.parse(json.getBytes(StandardCharsets.UTF_8),262144,2000));
    }
   }
   return m;
  });
 }

 public Saved save(TrustedAccessContext a,UUID command,long expectedRevision,Map<String,Object> content,Instant now){
  NursingDb.need(a,"nursing_handover:submit");
  check(content);
  return write(a,command,expectedRevision,content,now);
 }
 /** Empties the draft after the handover was sent. */
 public Saved clear(TrustedAccessContext a,UUID command,long expectedRevision,Instant now){
  NursingDb.need(a,"nursing_handover:submit");
  return write(a,command,expectedRevision,null,now);
 }

 /** Saves the caller's draft, or empties it when content is null. Refuses a revision the window did not see. */
 private Saved write(TrustedAccessContext a,UUID command,long expected,Map<String,Object> content,Instant now){
  String json=content==null?null:NursingJson.canonical(content),digest=NursingJson.sha256(json==null?"cleared":json);
  return NursingDb.inTx(connections,c->{
   UUID draft=null;long revision=0;
   try(PreparedStatement s=c.prepareStatement("SELECT draft_id,revision,last_command_id,content_digest,saved_at FROM nursing_handover_drafts WHERE author_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,a.actorId());
    try(ResultSet r=s.executeQuery()){if(r.next()){
     draft=r.getObject(1,UUID.class);revision=r.getLong(2);
     if(command.equals(r.getObject(3,UUID.class))){
      if(!digest.equals(r.getString(4)))throw new Refused("command_id_reused");
      return new Saved(revision,NursingDb.ts(r,5),true);
     }
    }}
   }
   if(revision!=expected)throw new Refused("version_conflict");
   if(draft==null&&json==null)return new Saved(0,now,true); // nothing to empty
   long next=revision+1;
   if(draft==null){
    draft=UUID.randomUUID();
    NursingDb.exec(c,"INSERT INTO nursing_handover_drafts (tenant_id,facility_id,author_id,draft_id,revision,content,content_digest,last_command_id,authorization_ref,saved_at) VALUES (?,?,?,?,?,?::jsonb,?,?,?,?)",
     a.tenantId(),a.facilityId(),a.actorId(),draft,next,json,digest,command,authRef,now);
   }else if(NursingDb.exec(c,"UPDATE nursing_handover_drafts SET revision=?,content=?::jsonb,content_digest=?,last_command_id=?,authorization_ref=?,saved_at=? WHERE author_id=? AND revision=?",
     next,json,digest,command,authRef,now,a.actorId(),revision)!=1)throw new Refused("version_conflict");
   NursingDb.outbox(c,a,"nursing_handover_draft",draft,next,json==null?"nursing_handover_draft.cleared":"nursing_handover_draft.saved",command,authRef,null);
   return new Saved(next,now,false);
  });
 }
}
