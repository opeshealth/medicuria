package org.medicuria.triage;

import java.time.Instant;
import java.time.ZoneId;
import java.util.*;

/** The emergency shift handover (V640) without a database: accepted values, replay digest, reference, view, route table. Synthetic values only. */
public final class ShiftHandoverRecordTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}
 static void refused(Runnable r,String what){try{r.run();}catch(IllegalArgumentException e){assertions++;return;}throw new AssertionError(what);}

 public static void main(String[] args){
  String c1="00000000-0000-4000-8000-000000000001",p1="00000000-0000-4000-8000-000000000011";
  String c2="00000000-0000-4000-8000-000000000002",p2="00000000-0000-4000-8000-000000000012";
  // message
  ok(ShiftHandoverRecord.message("  Bed 3 waiting for CT.\n").equals("Bed 3 waiting for CT."),"message trimmed");
  ok(ShiftHandoverRecord.message("a\tb\nc").contains("\t"),"tab and line break allowed");
  refused(()->ShiftHandoverRecord.message("   "),"blank refused");
  refused(()->ShiftHandoverRecord.message(null),"null refused");
  refused(()->ShiftHandoverRecord.message("x".repeat(4001)),"too long refused");
  ok(ShiftHandoverRecord.message("x".repeat(4000)).length()==4000,"4000 allowed");
  refused(()->ShiftHandoverRecord.message("bad\u0007bell"),"control character refused");
  // patients
  ok(ShiftHandoverRecord.patients("").isEmpty(),"empty list allowed");
  var two=ShiftHandoverRecord.patients(c1+":"+p1+","+c2+":"+p2);
  ok(two.size()==2&&two.get(0).caseId().toString().equals(c1)&&two.get(1).patientId().toString().equals(p2),"pairs kept in order");
  refused(()->ShiftHandoverRecord.patients(c1+":"+p1+","+c1+":"+p2),"same case twice refused");
  refused(()->ShiftHandoverRecord.patients(c1),"case without patient refused");
  refused(()->ShiftHandoverRecord.patients("0000000A-0000-4000-8000-00000000000B:"+p1),"upper case refused");
  refused(()->ShiftHandoverRecord.patients(c1+":"+p1+","),"trailing comma refused");
  refused(()->ShiftHandoverRecord.patients(null),"null refused");
  // as many as the table takes (V640: position 1 to 100), and not one more
  var many=new StringJoiner(",");
  for(int i=0;i<100;i++)many.add(String.format("00000000-0000-4000-8000-%012x:%s",i+100,p1));
  ok(ShiftHandoverRecord.patients(many.toString()).size()==100,"100 allowed");
  many.add(String.format("00000000-0000-4000-8000-%012x:%s",200,p1));
  refused(()->ShiftHandoverRecord.patients(many.toString()),"more than 100 refused");
  // digest
  String d=ShiftHandoverRecord.digest("m",two);
  ok(d.matches("[0-9a-f]{64}"),"digest hex");
  ok(d.equals(ShiftHandoverRecord.digest("m",ShiftHandoverRecord.patients(c1+":"+p1+","+c2+":"+p2))),"digest stable");
  ok(!d.equals(ShiftHandoverRecord.digest("m2",two)),"message changes digest");
  ok(!d.equals(ShiftHandoverRecord.digest("m",List.of(two.get(0)))),"patients change digest");
  // reference: hospital date (Douala, UTC+1) and id prefix
  UUID id=UUID.fromString("abcdef12-0000-4000-8000-000000000000");
  String ref=ShiftHandoverRecord.reference(id,Instant.parse("2026-12-18T23:30:00Z"),ZoneId.of("Africa/Douala"));
  ok(ref.equals("HO-20261219-ABCDEF"),"reference uses hospital date: "+ref);
  ok(ref.matches("^HO-[0-9]{8}-[0-9A-F]{6}$"),"reference matches V640 CHECK");
  // view: hidden patients counted, not shown
  UUID w=UUID.fromString("00000000-0000-4000-8000-0000000000aa");
  var s=new ShiftHandoverRecord.Stored(id,ref,"m",w,Instant.parse("2026-12-19T07:00:00Z"),null,null,two);
  var v=ShiftHandoverRecord.view(s,p->p.toString().equals(p1));
  ok("WAITING".equals(v.get("status")),"waiting");
  ok(Integer.valueOf(2).equals(v.get("patientCount"))&&Integer.valueOf(1).equals(v.get("patientsNotShown")),"counts");
  ok(((List<?>)v.get("patients")).size()==1,"only visible patient listed");
  var acc=new ShiftHandoverRecord.Stored(id,ref,"m",w,Instant.parse("2026-12-19T07:00:00Z"),UUID.randomUUID(),Instant.parse("2026-12-19T07:05:00Z"),List.of());
  ok("ACCEPTED".equals(ShiftHandoverRecord.view(acc,p->true).get("status")),"accepted");
  // a full department: a hundred patients and the longest message are read; before, the seventh patient was refused as "invalid_request"
  var pairs=new java.util.StringJoiner(",");
  for(int i=0;i<ShiftHandoverRecord.PATIENTS_MAX;i++)pairs.add(UUID.randomUUID()+":"+UUID.randomUUID());
  String body="{\"commandId\":\""+c1+"\",\"message\":\""+"m".repeat(ShiftHandoverRecord.MESSAGE_MAX)+"\",\"patients\":\""+pairs+"\"}";
  var full=org.medicuria.http.StrictJson.parse(body.getBytes(java.nio.charset.StandardCharsets.UTF_8),16,ShiftHandoverRecord.TEXT_MAX);
  ok(ShiftHandoverRecord.patients((String)full.get("patients")).size()==ShiftHandoverRecord.PATIENTS_MAX,"a hundred patients are handed over");
  ok(ShiftHandoverRecord.message((String)full.get("message")).length()==ShiftHandoverRecord.MESSAGE_MAX,"the longest message is read");
  // routes
  ok(ShiftHandoverHttpHandler.handles("/api/v1/triage/emergency/handovers"),"list route");
  ok(ShiftHandoverHttpHandler.handles("/api/v1/triage/emergency/handovers/"+c1),"one route");
  ok(ShiftHandoverHttpHandler.handles("/api/v1/triage/emergency/handovers/"+c1+"/accept"),"accept route");
  ok(!ShiftHandoverHttpHandler.handles("/api/v1/triage/emergency/handovers/0000000A-0000-4000-8000-00000000000B"),"upper case id not routed");
  ok(!ShiftHandoverHttpHandler.handles("/api/v1/triage/emergency/resuscitations"),"resuscitation not routed here");
  ok(!ResuscitationHttpHandler.handles("/api/v1/triage/emergency/handovers"),"handovers not routed to resuscitation");
  // refusal codes
  ok(ShiftHandoverHttpHandler.status("own_handover")==403,"own handover 403");
  ok(ShiftHandoverHttpHandler.status("already_accepted")==409,"already accepted 409");
  ok(ShiftHandoverHttpHandler.status("command_id_reused")==409,"reused 409");
  System.out.println("ShiftHandoverRecordTest: "+assertions+" assertions passed");
 }
}
