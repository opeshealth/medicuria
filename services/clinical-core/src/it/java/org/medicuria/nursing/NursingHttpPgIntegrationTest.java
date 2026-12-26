package org.medicuria.nursing;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/** M10 adapter over loopback HTTP -> module gate -> bearer admission -> restricted PostgreSQL role. Synthetic identities only. */
final class NursingHttpPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static NursingFixture fixture()throws java.sql.SQLException{ready();return new NursingFixture();}
 private static final String BASE="/api/v1/clinical/nursing";
 private final Map<String,String> env=new HashMap<>();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;private NursingFixture f;
 private final Map<String,UUID> actors=new HashMap<>();private final Map<String,Set<String>> caps=new HashMap<>();private final Map<String,UUID> facility=new HashMap<>();
 private static String tok(String n){return "MEDICURIA_NURSING_TEST_TOKEN_"+n+"_0123456789";}
 private void person(String name,Set<String> c,UUID fac){UUID id=UUID.randomUUID();actors.put(tok(name),id);caps.put(tok(name),c);facility.put(tok(name),fac);f.shifts.put(id);}
 private void start()throws Exception{start(fx->actor->fx.shifts);}
 private void start(java.util.function.Function<NursingFixture,NursingHttpHandler.ScopedShifts> shifts)throws Exception{
  f=fixture();Instant now=Instant.now();
  person("LEAD",NursingFixture.ALL,f.fac);person("NURSE",NursingFixture.ALL,f.fac);person("NURSE2",NursingFixture.ALL,f.fac);person("VIEW",Set.of("nursing_task:read","nursing_plan:read"),f.fac);person("ELSE",NursingFixture.ALL,f.fac2);
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,f.tenant,facility.get(t),now.minusSeconds(60),now.plusSeconds(900),true,false));},
   id->{String t=actors.entrySet().stream().filter(e->e.getValue().equals(id.actor())).map(Map.Entry::getKey).findFirst().orElseThrow();return Optional.of(new TrustedSessionAdmission.Privileges(caps.get(t),Set.of(),true,true));},"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new NursingHttpHandler(new BearerAdmission(session),a->f.scoped(a),shifts.apply(f),new NursingModuleGate(env::get),Clock.systemUTC()));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private void enable(){env.put("MEDICURIA_M10_ENABLED","true");env.put("MEDICURIA_M10_AUTHORIZATION_REF",NursingFixture.AUTH);}
 private HttpResponse<String> call(String method,String path,String token,String body,String... headers)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  for(int i=0;i<headers.length;i+=2)b.header(headers[i],headers[i+1]);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private static String id(){return UUID.randomUUID().toString();}

 private record Published(UUID roster,UUID staff,UUID shift,UUID template){}
 /** Seed independent HR publication state under the disposable database administrator. All feed reads go through HTTPS and the HR runtime role. */
 private Published roster(UUID cell,UUID facilityId,UUID employee)throws Exception{
  UUID dept=UUID.randomUUID(),position=UUID.randomUUID(),staff=UUID.randomUUID(),template=UUID.randomUUID();
  UUID roster=UUID.randomUUID(),shift=UUID.randomUUID(),author=UUID.randomUUID(),reviewer=UUID.randomUUID();
  String code="T"+dept.toString().substring(0,8).toUpperCase(Locale.ROOT);
  try(var c=NursingFixture.admin()){
   c.setAutoCommit(false);
   f.exec(c,"INSERT INTO medicuria_hr.departments VALUES(?,?,?,?,?)",dept,cell,facilityId,code,"Synthetic ward");
   f.exec(c,"INSERT INTO medicuria_hr.positions VALUES(?,?,?,?,?,?)",position,cell,facilityId,dept,code,"Synthetic staff");
   f.exec(c,"INSERT INTO medicuria_hr.staff(id,cell_id,facility_id,staff_number,given_name,family_name,status,classification,department_id,position_id,user_ref,hire_date,last_effective_date,version,created_by) VALUES(?,?,?,?,'Synthetic','Employee','ACTIVE','STANDARD',?,?,?,current_date,current_date,1,?)",staff,cell,facilityId,code,dept,position,employee,author);
   f.exec(c,"INSERT INTO medicuria_hr.shift_templates VALUES(?,?,?,?,time '08:00',480)",template,cell,facilityId,code);
   f.exec(c,"INSERT INTO medicuria_hr.rosters(id,cell_id,facility_id,department_id,period_start,period_end,revision,status,created_by,reviewed_by,reviewed_at,version) VALUES(?,?,?,?,current_date,current_date+1,1,'PUBLISHED',?,?,now(),1)",roster,cell,facilityId,dept,author,reviewer);
   f.exec(c,"INSERT INTO medicuria_hr.roster_shifts(id,cell_id,facility_id,roster_id,template_id,staff_id,starts_at,ends_at) VALUES(?,?,?,?,?,?,now()-interval '1 hour',now()+interval '2 hours')",shift,cell,facilityId,roster,template,staff);
   c.commit();
  }
  return new Published(roster,staff,shift,template);
 }
 @Test void realPublishedRosterIsScopedAndRecheckedOnEveryHandover(@org.junit.jupiter.api.io.TempDir java.nio.file.Path temp)throws Exception{
  ready();
  try(var peer=new M24RosterTestPeer(temp)){
   peer.start();
   start(fx->new M24PublishedRoster(peer.settings(),fx.cell,fx.tenant,Clock.systemUTC(),peer.client));
   try{
    enable();
    var stay=f.admitted();
    UUID nurse=actors.get(tok("NURSE")),receiver=actors.get(tok("NURSE2"));
    // This hospital asks for a published shift to assign work (V1455). A handover goes on without one and says so (V1240), checked further down.
    f.taskWithoutShift(false);f.activate("ROSTER-1",60,false,false,null);var planner=f.who();
    var task=f.tasks(planner).create(planner,UUID.randomUUID(),new NursingTaskJdbc.Create(stay.encounter(),stay.patient(),null,f.cat("ROSTER-1"),"synthetic","ROUTINE",Instant.now().plusSeconds(1800)),f.now);
    String path=BASE+"/tasks/"+task.taskId()+"/assign",command=id();
    String body="{\"commandId\":\""+command+"\",\"expectedVersion\":1,\"assigneeId\":\""+nurse+"\"}";
    String handovers=BASE+"/encounters/"+stay.encounter()+"/handovers";
    java.util.function.Function<String,String> note=cmd->NursingJson.render(Map.of("commandId",cmd,"patientId",stay.patient().toString(),"receiverId",receiver.toString(),
     "situation","s","background","b","assessment","a","recommendation","r","outstandingTaskIds",List.of()));
    assertEquals(503,call("POST",path,tok("LEAD"),body).statusCode(),"unprovisioned facility denies");
    peer.issue(f.cell,f.fac);
    roster(f.cell,f.fac2,nurse);
    roster(UUID.randomUUID(),f.fac,nurse);
    assertEquals(403,call("POST",path,tok("LEAD"),body).statusCode(),"other facility and other cell rows confer no shift");
    String early=id();var unverified=call("POST",handovers,tok("NURSE"),note.apply(early));
    assertEquals(201,unverified.statusCode(),unverified.body());
    assertNull(f.str("SELECT sender_shift_id::text FROM nursing_handovers WHERE command_id=?",UUID.fromString(early)),"the handover names no shift: rows of another facility or cell are never borrowed");
    var withdrawn=call("POST",BASE+"/handovers/"+field(unverified.body(),"handoverId")+"/withdraw",tok("NURSE"),"{\"commandId\":\""+id()+"\",\"reasonCode\":\"WRONG_RECEIVER\"}");
    assertEquals(200,withdrawn.statusCode(),withdrawn.body());
    var local=roster(f.cell,f.fac,nurse);
    for(var invalid:List.of(Map.<String,Object>of("medicuria_cell",f.tenant.toString()),Map.<String,Object>of("medicuria_facility",f.fac2.toString()),
     Map.<String,Object>of("aud","another"),Map.<String,Object>of("sub",nurse.toString()),Map.<String,Object>of("medicuria_permissions",List.of("m24:shift_authority_read","m24:roster_read")),
     Map.<String,Object>of("medicuria_grant_expires",Instant.now().minusSeconds(10).getEpochSecond()))){
     peer.token(f.fac,f.cell,f.fac,invalid,peer.signingKey.getPrivate());
     assertEquals(503,call("POST",path,tok("LEAD"),body).statusCode());
    }
    var wrongSigner=java.security.KeyPairGenerator.getInstance("RSA");wrongSigner.initialize(2048);
    peer.token(f.fac,f.cell,f.fac,Map.of(),wrongSigner.generateKeyPair().getPrivate());
    assertEquals(503,call("POST",path,tok("LEAD"),body).statusCode(),"M24 validates the signature before releasing a roster");
    peer.issue(f.cell,f.fac);
    var overlap=roster(f.cell,f.fac,nurse);
    assertEquals(503,call("POST",path,tok("LEAD"),body).statusCode(),"two covering published rows refuse");
    f.execAdmin("UPDATE medicuria_hr.rosters SET status='SUPERSEDED' WHERE id=?",overlap.roster());
    assertEquals(0L,f.count("SELECT count(*) FROM nursing_task_events WHERE command_id=?",UUID.fromString(command)),"no refused call assigned anything");
    var assigned=call("POST",path,tok("LEAD"),body);
    assertEquals(201,assigned.statusCode(),assigned.body());
    assertEquals(local.shift().toString(),f.str("SELECT assignment_shift_id::text FROM nursing_tasks WHERE task_id=?",task.taskId()));
    String sent=id();var result=call("POST",handovers,tok("NURSE"),note.apply(sent));
    assertEquals(201,result.statusCode(),result.body());
    String handover=field(result.body(),"handoverId");
    assertEquals(local.shift().toString(),f.str("SELECT sender_shift_id::text FROM nursing_handovers WHERE command_id=?",UUID.fromString(sent)));
    java.nio.file.Files.delete(temp.resolve(f.fac+".jwt"));
    String again="{\"commandId\":\""+id()+"\",\"expectedVersion\":2,\"assigneeId\":\""+receiver+"\"}";
    assertEquals(503,call("POST",path,tok("LEAD"),again).statusCode(),"removing the mounted credential denies the next lookup");
    peer.issue(f.cell,f.fac);
    var incoming=roster(f.cell,f.fac,receiver);
    f.execAdmin("UPDATE medicuria_hr.staff SET status='SUSPENDED' WHERE id=?",incoming.staff());
    assertEquals(403,call("POST",path,tok("LEAD"),again).statusCode(),"a withheld employee is given no work");
    f.execAdmin("UPDATE medicuria_hr.staff SET status='ACTIVE' WHERE id=?",incoming.staff());
    f.execAdmin("UPDATE medicuria_hr.rosters SET status='SUPERSEDED' WHERE id=?",incoming.roster());
    // Stopped by HR while no shift names the person: the handover, open to somebody merely off the roster, is refused.
    f.execAdmin("UPDATE medicuria_hr.staff SET status='SUSPENDED' WHERE id=?",incoming.staff());
    var stopped=call("POST",BASE+"/handovers/"+handover+"/acknowledge",tok("NURSE2"),NursingJson.render(Map.of("commandId",id())));
    assertEquals(403,stopped.statusCode(),stopped.body());assertEquals("withheld_by_hr",field(stopped.body(),"code"));
    f.execAdmin("UPDATE medicuria_hr.staff SET status='ACTIVE' WHERE id=?",incoming.staff());
    assertEquals(403,call("POST",path,tok("LEAD"),again).statusCode(),"withdrawn row cannot authorize the assignee");
    var current=roster(f.cell,f.fac,receiver);
    assertEquals(201,call("POST",path,tok("LEAD"),again).statusCode(),"same command succeeds after a current shift is published");
    String ackPath=BASE+"/handovers/"+handover+"/acknowledge",ackBody=NursingJson.render(Map.of("commandId",id()));
    assertEquals(403,call("POST",ackPath,tok("NURSE"),ackBody).statusCode(),"the sender never acknowledges, with or without a roster");
    assertEquals(200,call("POST",ackPath,tok("NURSE2"),ackBody).statusCode());
    assertEquals(current.shift().toString(),f.str("SELECT decision_shift_id::text FROM nursing_handovers WHERE handover_id=?",UUID.fromString(handover)));
   }finally{server.stop(0);}
  }
 }
 @Test void everyRouteRefusesWith503UntilBothTheFlagAndTheAuthorizationReferenceAreConfigured()throws Exception{
  start();try{
   String u=id();
   List<String[]> routes=List.of(new String[]{"GET",BASE+"/policies"},new String[]{"POST",BASE+"/policies"},new String[]{"GET",BASE+"/care-plans/"+u},new String[]{"POST",BASE+"/care-plans/"+u+"/publish"},
    new String[]{"GET",BASE+"/my-tasks"},new String[]{"POST",BASE+"/tasks/"+u+"/perform"},new String[]{"POST",BASE+"/tasks/escalation-sweep"},new String[]{"GET",BASE+"/my-handovers"},new String[]{"POST",BASE+"/handovers/"+u+"/acknowledge"},
    new String[]{"GET",BASE+"/does-not-exist"},new String[]{"DELETE",BASE+"/policies"});
   Map<String,String> states=new LinkedHashMap<>();
   states.put("nothing configured",null);
   for(var s:List.of(Map.of("MEDICURIA_M10_ENABLED","true"),Map.of("MEDICURIA_M10_AUTHORIZATION_REF","SYN-REF-1"),Map.of("MEDICURIA_M10_ENABLED","TRUE","MEDICURIA_M10_AUTHORIZATION_REF","SYN-REF-1"),Map.of("MEDICURIA_M10_ENABLED","true","MEDICURIA_M10_AUTHORIZATION_REF","  ")))
    for(var r:routes)for(String token:new String[]{null,tok("LEAD")}){
     env.clear();env.putAll(s);
     var res=call(r[0],r[1],token,r[0].equals("POST")?"{}":null);
     assertEquals(503,res.statusCode(),s+" "+r[0]+" "+r[1]);assertEquals("module_not_authorized",field(res.body(),"code"));
    }
   env.clear();
   for(var r:routes)for(String token:new String[]{null,tok("LEAD")}){var res=call(r[0],r[1],token,r[0].equals("POST")?"{}":null);assertEquals(503,res.statusCode(),"default "+r[1]);assertEquals("module_not_authorized",field(res.body(),"code"));}
   assertEquals(0L,f.count("SELECT count(*) FROM nursing_task_policies WHERE tenant_id=?",f.tenant),"a refused module writes nothing");
   enable();
   assertEquals(401,call("GET",BASE+"/policies",null,null).statusCode(),"enabled: now ordinary authentication applies");
   assertEquals(200,call("GET",BASE+"/policies",tok("LEAD"),null).statusCode());
   assertEquals(404,call("GET",BASE+"/does-not-exist",tok("LEAD"),null).statusCode());
   env.remove("MEDICURIA_M10_AUTHORIZATION_REF");
   assertEquals(503,call("GET",BASE+"/policies",tok("LEAD"),null).statusCode(),"revoking the reference closes the module again at once");
  }finally{server.stop(0);}
 }

 @Test void theWholeNursingFlowOverHttpWithMakerCheckerAndShiftBoundAcknowledgement()throws Exception{
  start();enable();try{
   var st=f.admitted();String enc=st.encounter().toString(),pat=st.patient().toString();
   // governed policy: proposed by one person, activated by another
   var p=call("POST",BASE+"/policies",tok("LEAD"),"{\"commandId\":\""+id()+"\",\"categorySystem\":\""+NursingFixture.SYS+"\",\"categoryCode\":\"HTTP-1\",\"graceSeconds\":60,\"critical\":false,\"requiresVerification\":true,\"sourceRef\":\"SYNTHETIC-SOURCE\"}");
   assertEquals(201,p.statusCode(),p.body());String pid=field(p.body(),"policyId");
   assertEquals(403,call("POST",BASE+"/policies/"+pid+"/review",tok("LEAD"),"{\"decision\":\"ACTIVATE\"}").statusCode(),"the proposer cannot activate");
   assertEquals(200,call("POST",BASE+"/policies/"+pid+"/review",tok("NURSE2"),"{\"decision\":\"ACTIVATE\"}").statusCode());
   // care plan; this hospital asks for a second person (setting m10.carePlan.secondPerson, off by default)
   f.secondPersonForCarePlans();
   String content="{\"title\":\"Synthetic plan\",\"goals\":[{\"description\":\"synthetic goal\"}]}";
   var c=call("POST",BASE+"/encounters/"+enc+"/care-plans",tok("NURSE"),"{\"commandId\":\""+id()+"\",\"patientId\":\""+pat+"\",\"content\":"+content+"}");
   assertEquals(201,c.statusCode(),c.body());String plan=field(c.body(),"planId");
   assertEquals(403,call("POST",BASE+"/care-plans/"+plan+"/publish",tok("NURSE"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":1}").statusCode(),"the author cannot publish");
   var pub=call("POST",BASE+"/care-plans/"+plan+"/publish",tok("LEAD"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":1}");assertEquals(201,pub.statusCode(),pub.body());
   var get=call("GET",BASE+"/care-plans/"+plan,tok("VIEW"),null);assertEquals(200,get.statusCode());assertTrue(get.body().contains("\"resourceType\":\"CarePlan\"")&&get.body().contains("ACTIVE"));
   var rev=call("POST",BASE+"/care-plans/"+plan+"/revisions",tok("NURSE"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":2,\"baseRevision\":1,\"content\":"+content.replace("Synthetic plan","Synthetic plan v2")+"}");assertEquals(201,rev.statusCode(),rev.body());
   assertEquals(403,call("POST",BASE+"/care-plans/"+plan+"/revisions/2/decision",tok("NURSE"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":3,\"decision\":\"APPROVE\"}").statusCode(),"own revision");
   assertEquals(201,call("POST",BASE+"/care-plans/"+plan+"/revisions/2/decision",tok("LEAD"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":3,\"decision\":\"APPROVE\"}").statusCode());
   // task: create, assign (shift-bound), perform (assignee only), verify (independent)
   String due=Instant.now().plusSeconds(3600).toString();
   var t=call("POST",BASE+"/encounters/"+enc+"/tasks",tok("LEAD"),"{\"commandId\":\""+id()+"\",\"patientId\":\""+pat+"\",\"carePlanId\":\""+plan+"\",\"categorySystem\":\""+NursingFixture.SYS+"\",\"categoryCode\":\"HTTP-1\",\"categoryDisplay\":\"Synthetic\",\"description\":\"synthetic task\",\"priority\":\"ROUTINE\",\"dueAt\":\""+due+"\"}");
   assertEquals(201,t.statusCode(),t.body());String task=field(t.body(),"taskId");
   var nurse=actors.get(tok("NURSE"));
   assertEquals(201,call("POST",BASE+"/tasks/"+task+"/assign",tok("LEAD"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":1,\"assigneeId\":\""+nurse+"\"}").statusCode());
   assertEquals(403,call("POST",BASE+"/tasks/"+task+"/perform",tok("NURSE2"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":2}").statusCode(),"not the assignee");
   var mine=call("GET",BASE+"/my-tasks",tok("NURSE"),null);assertEquals(200,mine.statusCode());assertTrue(mine.body().contains(task));
   assertEquals(201,call("POST",BASE+"/tasks/"+task+"/perform",tok("NURSE"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":2,\"note\":\"synthetic\"}").statusCode());
   assertEquals(403,call("POST",BASE+"/tasks/"+task+"/verify",tok("NURSE"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":3}").statusCode(),"self-verification");
   assertTrue(call("GET",BASE+"/tasks-to-verify",tok("NURSE2"),null).body().contains(task));
   assertEquals(201,call("POST",BASE+"/tasks/"+task+"/verify",tok("NURSE2"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":3}").statusCode());
   assertEquals(200,call("GET",BASE+"/tasks/"+task,tok("VIEW"),null).statusCode());
   assertEquals(200,call("GET",BASE+"/wards/"+st.ward()+"/tasks",tok("NURSE"),null).statusCode());
   assertEquals(409,call("POST",BASE+"/care-plans/"+plan+"/close",tok("LEAD"),"{\"commandId\":\""+id()+"\",\"expectedVersion\":2,\"outcome\":\"COMPLETE\",\"reasonCode\":\"GOALS_MET\"}").statusCode(),"stale version");
   // handover: receiver acknowledgement completes it
   var receiver=actors.get(tok("NURSE2"));
   var h=call("POST",BASE+"/encounters/"+enc+"/handovers",tok("NURSE"),"{\"commandId\":\""+id()+"\",\"patientId\":\""+pat+"\",\"receiverId\":\""+receiver+"\",\"situation\":\"s\",\"background\":\"b\",\"assessment\":\"a\",\"recommendation\":\"r\",\"outstandingTaskIds\":[\""+task+"\"]}");
   assertEquals(201,h.statusCode(),h.body());String ho=field(h.body(),"handoverId");
   assertEquals(403,call("POST",BASE+"/handovers/"+ho+"/acknowledge",tok("NURSE"),"{\"commandId\":\""+id()+"\"}").statusCode(),"sender");
   assertEquals(403,call("POST",BASE+"/handovers/"+ho+"/acknowledge",tok("LEAD"),"{\"commandId\":\""+id()+"\"}").statusCode(),"not the designated receiver");
   assertEquals(404,call("POST",BASE+"/handovers/"+ho+"/acknowledge",tok("ELSE"),"{\"commandId\":\""+id()+"\"}").statusCode(),"other facility");
   assertTrue(call("GET",BASE+"/my-handovers",tok("NURSE2"),null).body().contains(ho));
   f.handoverWithoutShift(false);f.shifts.stale=true;
   assertEquals(503,call("POST",BASE+"/handovers/"+ho+"/acknowledge",tok("NURSE2"),"{\"commandId\":\""+id()+"\"}").statusCode(),"the hospital asks for a published shift and the roster cannot be read");
   f.shifts.stale=false;String ack=id();
   assertEquals(200,call("POST",BASE+"/handovers/"+ho+"/acknowledge",tok("NURSE2"),"{\"commandId\":\""+ack+"\"}").statusCode());
   assertEquals(200,call("POST",BASE+"/handovers/"+ho+"/acknowledge",tok("NURSE2"),"{\"commandId\":\""+ack+"\"}").statusCode(),"replay");
   assertTrue(call("GET",BASE+"/handovers?scope=myHistory",tok("NURSE2"),null).body().contains(ho),"receiver sees decided handover");
   assertTrue(call("GET",BASE+"/handovers?scope=myHistory",tok("NURSE"),null).body().contains(ho),"sender sees decided handover");
   assertFalse(call("GET",BASE+"/handovers?scope=myHistory",tok("LEAD"),null).body().contains(ho),"bystander does not");
   assertEquals(409,call("POST",BASE+"/handovers/"+ho+"/acknowledge",tok("NURSE2"),"{\"commandId\":\""+id()+"\"}").statusCode(),"already decided");
   assertTrue(call("GET",BASE+"/handovers/"+ho,tok("VIEW"),null).statusCode()==403,"no handover capability");
   assertTrue(call("GET",BASE+"/handovers/"+ho,tok("NURSE"),null).body().contains("\"complete\":true"));
   // every command left one hash-chained audit entry (same count as the outbox events) and the chain verifies
   assertEquals(f.count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type LIKE 'nursing%'",f.tenant),f.count("SELECT count(*) FROM nursing_audit_chain WHERE tenant_id=?",f.tenant));
   assertNull(f.str("SELECT nursing_audit_chain_first_break(?,?)::text",f.tenant,f.fac),"the audit chain is intact");
   assertEquals(0L,f.count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type LIKE 'nursing%' AND payload->>'authorizationRef' IS DISTINCT FROM ?",f.tenant,NursingFixture.AUTH));
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  start();enable();try{
   var st=f.admitted();String enc=st.encounter().toString(),pat=st.patient().toString();String path=BASE+"/encounters/"+enc+"/care-plans";
   String body="{\"commandId\":\""+id()+"\",\"patientId\":\""+pat+"\",\"content\":{\"title\":\"x\"}}";
   assertEquals(401,call("GET",path,tok("NOBODY"),null).statusCode());
   assertEquals(400,call("POST",path,tok("NURSE"),body,"X-Tenant-Id",f.tenant.toString()).statusCode(),"forged scope header");
   assertEquals(400,call("POST",path,tok("NURSE"),body,"X-Actor-Id",id()).statusCode());
   assertEquals(400,call("POST",path,tok("NURSE"),body,"Origin","https://evil.example").statusCode());
   assertEquals(400,call("POST",path,tok("NURSE"),body.replace("}}","},\"tenantId\":\""+f.tenant+"\"}")).statusCode(),"forged scope field");
   assertEquals(400,call("POST",path,tok("NURSE"),body.replace("\"commandId\"","\"actorId\":\""+id()+"\",\"commandId\"")).statusCode());
   assertEquals(400,call("POST",path,tok("NURSE"),"{\"commandId\":\"nope\",\"patientId\":\""+pat+"\",\"content\":{\"title\":\"x\"}}").statusCode());
   assertEquals(400,call("POST",path,tok("NURSE"),"{").statusCode());
   assertEquals(422,call("POST",path,tok("NURSE"),"{\"commandId\":\""+id()+"\",\"patientId\":\""+pat+"\",\"content\":{\"title\":\"x\",\"unknownField\":1}}").statusCode(),"closed content shape");
   assertEquals(415,call("POST",path,tok("NURSE"),body,"Content-Type","text/plain").statusCode());
   assertEquals(405,call("DELETE",path,tok("NURSE"),null).statusCode());
   assertEquals(404,call("GET",path+"?x=1",tok("NURSE"),null).statusCode(),"no query on non-list routes");
   assertEquals(400,call("GET",BASE+"/my-tasks?limit=1000",tok("NURSE"),null).statusCode());
   assertEquals(400,call("GET",BASE+"/my-tasks?tenant=x",tok("NURSE"),null).statusCode());
   assertEquals(403,call("POST",path,tok("VIEW"),body).statusCode(),"wrong role");
   assertEquals(404,call("GET",BASE+"/care-plans/"+id(),tok("NURSE"),null).statusCode());
   assertEquals(404,call("GET",BASE+"/care-plans/"+id(),tok("ELSE"),null).statusCode());
   assertEquals(409,call("POST",path,tok("NURSE"),body.replace(pat,id())).statusCode(),"patient does not match the bed placement");
  }finally{server.stop(0);}
 }
}
