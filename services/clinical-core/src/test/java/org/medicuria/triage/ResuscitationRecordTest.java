package org.medicuria.triage;

import java.time.Instant;
import java.time.ZoneId;
import java.util.*;

/** The emergency resuscitation record (V531) without a database: accepted values, replay digest, episode view, route table. Synthetic values only. */
public final class ResuscitationRecordTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}
 static void refused(Runnable r,String what){try{r.run();}catch(IllegalArgumentException e){assertions++;return;}throw new AssertionError(what);}
 static ResuscitationRecord.Event ev(UUID id,UUID episode,long seq,String kind,UUID leader,String note,String result,Instant at){
  return new ResuscitationRecord.Event(id,episode,seq,kind,leader,note,result,UUID.fromString("00000000-0000-4000-8000-0000000000aa"),at);
 }

 public static void main(String[] args){
  // accepted values: the drawn "Timed entry" kinds and "End resuscitation" results, nothing else
  for(String k:List.of("AIRWAY","BREATHING","CIRCULATION","MEDICINE_GIVEN","READING","OTHER"))ok(ResuscitationRecord.entryKind(k).equals(k),"kind "+k);
  refused(()->ResuscitationRecord.entryKind("airway"),"lower case kind refused");
  refused(()->ResuscitationRecord.entryKind("START"),"START is not a timed entry");
  refused(()->ResuscitationRecord.entryKind(null),"no kind refused");
  for(String r:List.of("STABILISED","TRANSFERRED_THEATRE_OR_ICU","DIED"))ok(ResuscitationRecord.result(r).equals(r),"result "+r);
  refused(()->ResuscitationRecord.result("UNKNOWN"),"unknown result refused");
  ok(ResuscitationRecord.note("  Adrenaline 1 mg IV\n").equals("Adrenaline 1 mg IV"),"note trimmed");
  ok(ResuscitationRecord.note("Rhythm check:\tVF").contains("\t"),"tab allowed");
  refused(()->ResuscitationRecord.note("   "),"blank note refused");
  refused(()->ResuscitationRecord.note("x".repeat(1001)),"note over 1000 refused");
  ok(ResuscitationRecord.note("x".repeat(1000)).length()==1000,"note of 1000 accepted");
  refused(()->ResuscitationRecord.note("a\u0000b"),"control character refused");

  // digest: same content same digest; other content, kind or case another
  UUID c1=UUID.fromString("11111111-1111-4111-8111-111111111111"),c2=UUID.fromString("22222222-2222-4222-8222-222222222222");
  String d=ResuscitationRecord.digest(c1,"AIRWAY","Bag-mask");
  ok(d.matches("[0-9a-f]{64}"),"digest is sha-256 hex");
  ok(d.equals(ResuscitationRecord.digest(c1,"AIRWAY","Bag-mask")),"digest stable");
  ok(!d.equals(ResuscitationRecord.digest(c1,"AIRWAY","Intubated")),"digest follows content");
  ok(!d.equals(ResuscitationRecord.digest(c1,"BREATHING","Bag-mask")),"digest follows kind");
  ok(!d.equals(ResuscitationRecord.digest(c2,"AIRWAY","Bag-mask")),"digest follows case");

  // view
  UUID patient=UUID.fromString("33333333-3333-4333-8333-333333333333"),leader=UUID.fromString("44444444-4444-4444-8444-444444444444");
  ok(ResuscitationRecord.view(c1,patient,List.of())==null,"no record without a START");
  ok(ResuscitationRecord.running(List.of())==null,"nothing running");
  Instant t0=Instant.parse("2026-12-19T08:00:00Z");
  UUID s1=UUID.fromString("55555555-5555-4555-8555-555555555555");
  var events=new ArrayList<ResuscitationRecord.Event>();
  events.add(ev(s1,s1,1,"START",leader,null,null,t0));
  events.add(ev(UUID.randomUUID(),s1,2,"CIRCULATION",null,"CPR cycle 1, rhythm VF, shock 200 J",null,t0.plusSeconds(120)));
  events.add(ev(UUID.randomUUID(),s1,3,"MEDICINE_GIVEN",null,"Adrenaline 1 mg IV",null,t0.plusSeconds(240)));
  ok(ResuscitationRecord.running(events)==events.get(0),"episode running after START");
  var v=ResuscitationRecord.view(c1,patient,events);
  ok(Boolean.TRUE.equals(v.get("running")),"running");
  ok(leader.toString().equals(v.get("leaderStaffId")),"leader shown");
  ok(((List<?>)v.get("entries")).size()==2,"two timed entries, START not an entry");
  ok(v.get("result")==null&&v.get("endedAt")==null,"not ended");
  events.add(ev(UUID.randomUUID(),s1,4,"END",null,null,"STABILISED",t0.plusSeconds(900)));
  ok(ResuscitationRecord.running(events)==null,"nothing running after END");
  v=ResuscitationRecord.view(c1,patient,events);
  ok(Boolean.FALSE.equals(v.get("running"))&&"STABILISED".equals(v.get("result"))&&t0.plusSeconds(900).toString().equals(v.get("endedAt")),"ended with result");
  ok(Integer.valueOf(0).equals(v.get("earlierEpisodes")),"first episode");
  // a second episode on the same case shows only itself and counts the earlier one
  UUID s2=UUID.fromString("66666666-6666-4666-8666-666666666666");
  events.add(ev(s2,s2,5,"START",leader,null,null,t0.plusSeconds(3600)));
  v=ResuscitationRecord.view(c1,patient,events);
  ok(s2.toString().equals(v.get("episodeId"))&&((List<?>)v.get("entries")).isEmpty()&&Integer.valueOf(1).equals(v.get("earlierEpisodes")),"second episode");
  ok(ResuscitationRecord.running(events)==events.get(4),"second episode running");

  // route table
  ok(ResuscitationHttpHandler.handles("/api/v1/triage/emergency/resuscitations"),"list route");
  ok(ResuscitationHttpHandler.handles("/api/v1/triage/emergency/files/"+c1+"/resuscitation"),"record route");
  ok(ResuscitationHttpHandler.handles("/api/v1/triage/emergency/files/"+c1+"/resuscitation/entries"),"entries route");
  ok(ResuscitationHttpHandler.handles("/api/v1/triage/emergency/files/"+c1+"/resuscitation/end"),"end route");
  ok(!ResuscitationHttpHandler.handles("/api/v1/triage/emergency/files/"+"aaaaaaaa-1111-4111-8111-bbbbbbbbbbbb".toUpperCase()+"/resuscitation"),"upper-case id refused");
  ok(!ResuscitationHttpHandler.handles("/api/v1/triage/emergency/files/"+c1+"/resuscitation/delete"),"no delete route");
  ok(!ResuscitationHttpHandler.handles(null),"null path");
  ok(ResuscitationHttpHandler.status("command_id_reused")==409&&ResuscitationHttpHandler.status("permission_denied")==403&&ResuscitationHttpHandler.status("not_found")==404
   &&ResuscitationHttpHandler.status("already_running")==409&&ResuscitationHttpHandler.status("constraint_violation")==422&&ResuscitationHttpHandler.status("unavailable")==503,"status codes");

  // "today" is the hospital's day
  ZoneId douala=ZoneId.of("Africa/Douala");
  ok(Resuscitations.midnight(Instant.parse("2026-12-19T00:30:00Z"),douala).equals(Instant.parse("2026-12-18T23:00:00Z")),"Douala midnight (UTC+1)");
  System.out.println("ResuscitationRecordTest: "+assertions+" assertions passed");
 }
}
