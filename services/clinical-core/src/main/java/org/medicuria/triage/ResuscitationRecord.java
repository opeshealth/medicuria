package org.medicuria.triage;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.*;

/**
 * The emergency resuscitation record (V531) without database access: the accepted values, the content digest that makes a replayed command
 * recognisable, and the record assembled from the case's ordered events. {@link Resuscitations} stores; the V531 guard enforces the same order rules.
 * Events are only ever added: a correction is a new entry.
 */
public final class ResuscitationRecord {
 private ResuscitationRecord(){}
 public static final List<String> ENTRY_KINDS=List.of("AIRWAY","BREATHING","CIRCULATION","MEDICINE_GIVEN","READING","OTHER");
 public static final List<String> RESULTS=List.of("STABILISED","TRANSFERRED_THEATRE_OR_ICU","DIED");
 /** Database column bound (V531 CHECK), not a hospital choice. */
 public static final int NOTE_MAX=1000;

 public record Event(UUID eventId,UUID episodeId,long seq,String kind,UUID leader,String note,String result,UUID by,Instant at){}

 public static String entryKind(String kind){
  if(kind==null||!ENTRY_KINDS.contains(kind))throw new IllegalArgumentException("kind");
  return kind;
 }
 public static String result(String result){
  if(result==null||!RESULTS.contains(result))throw new IllegalArgumentException("result");
  return result;
 }
 /** What was done, trimmed: 1 to 1000 characters, line breaks and tabs allowed, other control characters refused. */
 public static String note(String raw){
  if(raw==null)throw new IllegalArgumentException("note");
  String v=raw.strip();
  if(v.isEmpty()||v.length()>NOTE_MAX)throw new IllegalArgumentException("note");
  for(int i=0;i<v.length();i++){char ch=v.charAt(i);if((ch<0x20&&ch!='\n'&&ch!='\r'&&ch!='\t')||ch==0x7f)throw new IllegalArgumentException("note");}
  return v;
 }

 /** SHA-256 of the command's meaning (case, kind and content), so the same commandId with other content is refused as reused. */
 public static String digest(UUID caseId,String kind,String content){
  try{
   byte[] h=MessageDigest.getInstance("SHA-256").digest((caseId+"\n"+kind+"\n"+(content==null?"":content)).getBytes(StandardCharsets.UTF_8));
   return HexFormat.of().formatHex(h);
  }catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /** The running or last episode of a case, from its events in seq order. Null when the case never had a resuscitation. */
 public static Map<String,Object> view(UUID caseId,UUID patientId,List<Event> events){
  Event start=null;List<Event> episode=new ArrayList<>();int episodes=0;
  for(Event e:events){
   if("START".equals(e.kind())){start=e;episode=new ArrayList<>();episodes++;}
   if(start!=null&&e.episodeId().equals(start.episodeId()))episode.add(e);
  }
  if(start==null)return null;
  Event end=episode.stream().filter(e->"END".equals(e.kind())).findFirst().orElse(null);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("caseId",caseId.toString());m.put("patientId",patientId==null?null:patientId.toString());
  m.put("episodeId",start.episodeId().toString());m.put("running",end==null);
  m.put("startedAt",start.at().toString());m.put("startedBy",start.by().toString());m.put("leaderStaffId",start.leader().toString());
  m.put("endedAt",end==null?null:end.at().toString());m.put("endedBy",end==null?null:end.by().toString());m.put("result",end==null?null:end.result());
  m.put("earlierEpisodes",episodes-1);
  List<Map<String,Object>> entries=new ArrayList<>();
  for(Event e:episode){
   if(!ENTRY_KINDS.contains(e.kind()))continue;
   Map<String,Object> x=new LinkedHashMap<>();
   x.put("entryId",e.eventId().toString());x.put("seq",e.seq());x.put("at",e.at().toString());x.put("by",e.by().toString());x.put("kind",e.kind());x.put("note",e.note());
   entries.add(x);
  }
  m.put("entries",entries);
  return m;
 }
 /** Whether the last event of a case leaves an episode open. */
 public static Event running(List<Event> events){
  Event last=events.isEmpty()?null:events.get(events.size()-1);
  if(last==null||"END".equals(last.kind()))return null;
  for(int i=events.size()-1;i>=0;i--)if("START".equals(events.get(i).kind()))return events.get(i);
  return null;
 }
}
