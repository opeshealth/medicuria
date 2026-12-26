package org.medicuria.triage;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * The emergency shift handover (V640) without database access: the accepted message and patient list, the content digest that makes a replayed
 * command recognisable, the reference shown on the drawn list, and the record as the API returns it. {@link ShiftHandovers} stores.
 */
public final class ShiftHandoverRecord {
 private ShiftHandoverRecord(){}
 /** Database column bound (V640 CHECK), not a hospital choice. */
 public static final int MESSAGE_MAX=4000;
 /** Request bound, as many as the V640 position CHECK allows; the screen says when patients are left out. Not a hospital choice. */
 public static final int PATIENTS_MAX=100;
 /** Longest text member of the write command: the patient list, one "caseId:patientId" pair (73 characters) and a comma each. Not a hospital choice. */
 public static final int TEXT_MAX=Math.max(MESSAGE_MAX,PATIENTS_MAX*74);
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

 public record HandedPatient(UUID caseId,UUID patientId){}
 public record Stored(UUID handoverId,String reference,String message,UUID writtenBy,Instant writtenAt,UUID acceptedBy,Instant acceptedAt,List<HandedPatient> patients){}

 /** The message for the next shift, trimmed: 1 to 4000 characters, line breaks and tabs allowed, other control characters refused. */
 public static String message(String raw){
  if(raw==null)throw new IllegalArgumentException("message");
  String v=raw.strip();
  if(v.isEmpty()||v.length()>MESSAGE_MAX)throw new IllegalArgumentException("message");
  for(int i=0;i<v.length();i++){char ch=v.charAt(i);if((ch<0x20&&ch!='\n'&&ch!='\r'&&ch!='\t')||ch==0x7f)throw new IllegalArgumentException("message");}
  return v;
 }

 /** "caseId:patientId" pairs separated by commas (the strict JSON reader takes no arrays); empty means no patient listed. Order kept, no repeats. */
 public static List<HandedPatient> patients(String raw){
  if(raw==null)throw new IllegalArgumentException("patients");
  if(raw.isEmpty())return List.of();
  String[] parts=raw.split(",",-1);
  if(parts.length>PATIENTS_MAX)throw new IllegalArgumentException("patients");
  var out=new ArrayList<HandedPatient>();var seen=new HashSet<UUID>();
  for(String p:parts){
   if(!p.matches(U+":"+U))throw new IllegalArgumentException("patients");
   UUID c=UUID.fromString(p.substring(0,36)),pt=UUID.fromString(p.substring(37));
   if(!seen.add(c))throw new IllegalArgumentException("patients");
   out.add(new HandedPatient(c,pt));
  }
  return List.copyOf(out);
 }

 /** SHA-256 of the command's meaning, so the same commandId with other content is refused as reused. */
 public static String digest(String message,List<HandedPatient> patients){
  var b=new StringBuilder(message).append('\n');
  for(var p:patients)b.append(p.caseId()).append(':').append(p.patientId()).append(',');
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b.toString().getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /** HO-yyyyMMdd-XXXXXX: the hospital's date of writing and the first six hex digits of the id (unique per facility by V640). */
 public static String reference(UUID id,Instant at,ZoneId zone){
  return "HO-"+DateTimeFormatter.BASIC_ISO_DATE.format(at.atZone(zone).toLocalDate())+"-"+id.toString().substring(0,6).toUpperCase(Locale.ROOT);
 }

 /** The record as the API returns it; patients the reader may not see are left out and counted. */
 public static Map<String,Object> view(Stored s,java.util.function.Predicate<UUID> visible){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("handoverId",s.handoverId().toString());m.put("reference",s.reference());m.put("message",s.message());
  m.put("writtenBy",s.writtenBy().toString());m.put("writtenAt",s.writtenAt().toString());
  m.put("status",s.acceptedBy()==null?"WAITING":"ACCEPTED");
  m.put("acceptedBy",s.acceptedBy()==null?null:s.acceptedBy().toString());m.put("acceptedAt",s.acceptedAt()==null?null:s.acceptedAt().toString());
  var list=new ArrayList<Map<String,Object>>();int hidden=0;
  for(var p:s.patients()){
   if(!visible.test(p.patientId())){hidden++;continue;}
   Map<String,Object> x=new LinkedHashMap<>();x.put("caseId",p.caseId().toString());x.put("patientId",p.patientId().toString());list.add(x);
  }
  m.put("patientCount",s.patients().size());m.put("patients",list);m.put("patientsNotShown",hidden);
  return m;
 }
}
