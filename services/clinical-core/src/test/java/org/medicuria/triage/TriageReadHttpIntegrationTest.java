package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.*;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;

/** Real loopback HTTP with a synthetic verified session and atomic test store. No live OIDC/RLS claims. */
public final class TriageReadHttpIntegrationTest {
  static int assertions;
  static void ok(boolean v){assertions++;if(!v)throw new AssertionError("read HTTP check "+assertions);}
  static final UUID T=TriageWorkflowBatchesTest.T,F=TriageWorkflowBatchesTest.F,P=TriageWorkflowBatchesTest.P,
    A=TriageWorkflowBatchesTest.A,C=TriageWorkflowBatchesTest.CASE,OTHER=TriageWorkflowBatchesTest.OTHER;
  static final Instant NOW=TriageWorkflowBatchesTest.NOW;
  static final String BASE="/api/v1/triage/patients/"+P+"/cases/"+C;
  static final String TOKEN="syntheticReadSession_12345";
  static final class Fixture implements AutoCloseable {
    final HttpServer server;final HttpClient client=HttpClient.newHttpClient();
    final TriageFakeAtomicStore store=new TriageFakeAtomicStore();
    final TriageReadHttpHandler handler;
    boolean validToken=true,validProof=true,wrongPatient=false,readGrant=true,failStore=false;
    Fixture()throws Exception{
      var session=new TrustedSessionAdmission(
       token->validToken&&TOKEN.equals(token)?Optional.of(new TrustedSessionAdmission.VerifiedIdentity(
          "synthetic-issuer","synthetic-audience",A,T,F,NOW.minusSeconds(60),NOW.plusSeconds(300),true,false)):Optional.empty(),
       identity->Optional.of(new TrustedSessionAdmission.Privileges(readGrant?TriageWorkflowBatchesTest.CAPS:Set.of("triage:queue"),Set.of(P),true,true)),
       "synthetic-issuer","synthetic-audience",(actor,now)->true);
      var coordinator=new TriageCommandCoordinator(store,TestPatientGates.ALLOW_ALL);
      coordinator.arrive(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,
        new TriagePersistencePort.Scope(T,F,P,C),new TriageCommand(UUID.randomUUID(),A,NOW,0,"synthetic intake"),null);
      var port=new TriagePersistencePort(){
       public <V> V transaction(java.util.function.Function<Unit,V> work){
        if(failStore)throw new IllegalStateException("secret-internal-SQL-password");
        return store.transaction(work);
       }
      };
      handler=new TriageReadHttpHandler(new BearerAdmission(session),(a,patient,capability,now)->validProof?
        Optional.of(new TrustedClinicalAccessEvidence(T,F,A,wrongPatient?OTHER:patient,NOW.minusSeconds(60),NOW.plusSeconds(300),
          true,true,true,true,true,true,true,TriageWorkflowBatchesTest.CAPS)):Optional.empty(),
        new TriageAuthenticatedReadGateway(port),Clock.fixed(NOW,ZoneOffset.UTC));
      server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);server.createContext("/",handler);server.start();
    }
    HttpResponse<String> fetch(String path,String method,Map<String,String> extra,boolean bearer)throws Exception{
      var builder=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+server.getAddress().getPort()+path))
        .method(method,HttpRequest.BodyPublishers.noBody());
      if(bearer)builder.header("Authorization","Bearer "+TOKEN);
      for(var e:extra.entrySet())builder.header(e.getKey(),e.getValue());
      return client.send(builder.build(),HttpResponse.BodyHandlers.ofString());
    }
    HttpResponse<String> fetch(String path)throws Exception{return fetch(path,"GET",Map.of("Accept","application/json"),true);}
    void notLeaking(HttpResponse<String> response){ok(!response.body().contains("secret-internal-SQL-password")&&
      !response.body().contains("synthetic intake"));}
    @Override public void close(){server.stop(0);client.close();}
  }
  public static void main(String[] args)throws Exception{
    ok(TriageReadHttpHandler.route(URI.create(BASE))!=null);
    ok(TriageReadHttpHandler.route(URI.create(BASE+"/history")).history());
    ok(TriageReadHttpHandler.route(URI.create(BASE+"?debug=true"))==null);
    ok(TriageReadHttpHandler.route(URI.create(BASE+"/history?afterRevision=0")).afterRevision()==0);
    ok(TriageReadHttpHandler.route(URI.create(BASE+"/history?afterRevision=500")).afterRevision()==500);
    ok(TriageReadHttpHandler.route(URI.create(BASE+"/history?afterRevision=01"))==null);
    ok(TriageReadHttpHandler.route(URI.create(BASE+"/history?afterRevision=1&afterRevision=2"))==null);
    ok(TriageReadHttpHandler.route(URI.create(BASE+"/history?afterRevision=2147483648"))==null);
    // The two reads added with the first delivery sit beside the case summary and take no query.
    ok(TriageReadHttpHandler.route(URI.create(BASE)).part()==null&&"history".equals(TriageReadHttpHandler.route(URI.create(BASE+"/history")).part()));
    ok("handoff".equals(TriageReadHttpHandler.route(URI.create(BASE+"/handoff")).part())&&!TriageReadHttpHandler.route(URI.create(BASE+"/handoff")).history());
    ok("assessment".equals(TriageReadHttpHandler.route(URI.create(BASE+"/assessment")).part())&&!TriageReadHttpHandler.route(URI.create(BASE+"/assessment")).history());
    ok(TriageReadHttpHandler.route(URI.create(BASE+"/handoff?afterRevision=1"))==null&&TriageReadHttpHandler.route(URI.create(BASE+"/assessment?debug=true"))==null);
    ok(TriageReadHttpHandler.route(URI.create(BASE+"/handoff/"))==null&&TriageReadHttpHandler.route(URI.create(BASE+"/assessments"))==null);
    ok(TriageReadHttpHandler.quoteJson("hello\"\\world\n").equals("\"hello\\\"\\\\world\\n\""));
    ok(TriageReadHttpHandler.route(URI.create(BASE.replace(C.toString(),"00000000-0000-0000-0000-00000000000X")))==null);
    try(var f=new Fixture()){
      var summary=f.fetch(BASE);ok(summary.statusCode()==200);
      ok(summary.body().contains("\"revision\":1")&&summary.body().contains("\"ARRIVED\""));
      ok(summary.body().contains(C.toString())&&!summary.body().contains(P.toString()));
      ok("no-store, private".equals(summary.headers().firstValue("Cache-Control").orElse("")));
      ok(summary.headers().firstValue("X-Request-ID").isPresent());
      f.notLeaking(summary);
      var history=f.fetch(BASE+"/history");ok(history.statusCode()==200);
      ok(history.body().contains("\"ARRIVAL\"")&&history.body().contains("\"revision\":1"));
      ok(history.body().contains("\"digest\"")&&!history.body().contains(A.toString()));
      f.notLeaking(history);
      var after=f.store.cases.get(new TriagePersistencePort.Scope(T,F,P,C));
      var cmd=new TriageCommand(UUID.randomUUID(),A,NOW.plusSeconds(1),1,"notes are never returned");
      f.store.seed(new TriageIntakeService().recordArrivalReason(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,after,cmd,"secret clinical note"));
      var next=f.fetch(BASE+"/history");ok(next.statusCode()==200&&next.body().contains("\"revision\":2"));
      ok(next.body().contains("ARRIVAL_REASON")&&!next.body().contains("secret clinical note"));
      f.notLeaking(next);
      ok(f.fetch(BASE.replace(P.toString(),OTHER.toString())).statusCode()==404);
      ok(f.fetch(BASE.replace(C.toString(),OTHER.toString())).statusCode()==404);
      ok(f.fetch(BASE+"/history?user="+A).statusCode()==404);
      ok(f.fetch(BASE+"/edit").statusCode()==404);
      ok(f.fetch(BASE,"POST",Map.of(),true).statusCode()==405);
      ok(f.fetch(BASE,"GET",Map.of("Cookie","session=evil"),true).statusCode()==400);
      ok(f.fetch(BASE,"GET",Map.of("Origin","https://evil.invalid"),true).statusCode()==400);
      ok(f.fetch(BASE,"GET",Map.of("Accept","text/html"),true).statusCode()==406);
      ok(f.fetch(BASE,"GET",Map.of(),false).statusCode()==401);
      f.validToken=false;ok(f.fetch(BASE).statusCode()==401);f.validToken=true;
      f.validProof=false;ok(f.fetch(BASE).statusCode()==404);f.validProof=true;
      f.wrongPatient=true;ok(f.fetch(BASE).statusCode()==404);f.wrongPatient=false;
      f.readGrant=false;ok(f.fetch(BASE).statusCode()==404);f.readGrant=true;
      // The assessment read: what is saved on the case, under the rule of the case summary. It is the one read here that returns saved text.
      var record=f.fetch(BASE+"/assessment");ok(record.statusCode()==200);
      ok(record.body().contains("\"caseId\":\""+C+"\"")&&record.body().contains("\"patientId\":\""+P+"\""));
      ok(record.body().contains("\"stage\":\"ARRIVED\"")&&record.body().contains("\"revision\":2")&&record.body().contains("\"signed\":false"));
      ok(record.body().contains("\"arrivalReason\":\"secret clinical note\"")&&record.body().contains("\"narrative\":null"));
      ok(record.body().contains("\"addenda\":[]")&&record.body().contains("\"declinedMeasurements\":[]")&&record.body().contains("\"observations\":[]"));
      ok("no-store, private".equals(record.headers().firstValue("Cache-Control").orElse("")));
      ok(!record.body().contains("secret-internal-SQL-password")&&!record.body().contains(A.toString()));
      ok(f.fetch(BASE.replace(C.toString(),OTHER.toString())+"/assessment").statusCode()==404);
      ok(f.fetch(BASE.replace(P.toString(),OTHER.toString())+"/assessment").statusCode()==404);
      ok(f.fetch(BASE+"/assessment","POST",Map.of(),true).statusCode()==405);
      ok(f.fetch(BASE+"/assessment","GET",Map.of(),false).statusCode()==401);
      f.validProof=false;ok(f.fetch(BASE+"/assessment").statusCode()==404);f.validProof=true;
      f.wrongPatient=true;ok(f.fetch(BASE+"/assessment").statusCode()==404);f.wrongPatient=false;
      f.readGrant=false;ok(f.fetch(BASE+"/assessment").statusCode()==404);f.readGrant=true;
      f.failStore=true;var down=f.fetch(BASE+"/assessment");ok(down.statusCode()==503);f.notLeaking(down);f.failStore=false;
      // The handoff read is served only where the doctor's queue is wired; without it the path answers as an unknown one.
      ok(f.fetch(BASE+"/handoff").statusCode()==404);
      var asked=new ArrayList<UUID>();
      var stands=new TriageReadHttpHandler.Handoff[]{new TriageReadHttpHandler.Handoff("HELD",OTHER,"AWAITING_PAYMENT",null)};
      f.handler.reportingHandoff((a,patient,caseId)->{ok(patient.equals(P));asked.add(caseId);return stands[0];});
      var held=f.fetch(BASE+"/handoff");
      ok(held.statusCode()==200&&held.body().contains("{\"handoff\":{\"outcome\":\"HELD\",\"pointId\":\""+OTHER+"\",\"waitingReason\":\"AWAITING_PAYMENT\"},\"ticketState\":null}"));
      stands[0]=new TriageReadHttpHandler.Handoff("QUEUED",OTHER,null,"IN_CONSULTATION");
      ok(f.fetch(BASE+"/handoff").body().contains("{\"handoff\":{\"outcome\":\"QUEUED\",\"pointId\":\""+OTHER+"\"},\"ticketState\":\"IN_CONSULTATION\"}"));
      stands[0]=new TriageReadHttpHandler.Handoff("NONE",null,null,null);
      ok(f.fetch(BASE+"/handoff").body().contains("{\"handoff\":{\"outcome\":\"NONE\",\"pointId\":null},\"ticketState\":null}"));
      ok(asked.size()==3&&asked.stream().allMatch(C::equals));
      // An answer the queue could not give in one of the three known forms is a failure, never a guess.
      stands[0]=new TriageReadHttpHandler.Handoff("QUEUED",OTHER,null,null);ok(f.fetch(BASE+"/handoff").statusCode()==503);
      stands[0]=new TriageReadHttpHandler.Handoff("NONE",null,null,null);
      // A case the caller may not read is refused before the queue is asked.
      int before=asked.size();
      ok(f.fetch(BASE.replace(C.toString(),OTHER.toString())+"/handoff").statusCode()==404);
      f.readGrant=false;ok(f.fetch(BASE+"/handoff").statusCode()==404);f.readGrant=true;
      f.wrongPatient=true;ok(f.fetch(BASE+"/handoff").statusCode()==404);f.wrongPatient=false;
      f.validProof=false;ok(f.fetch(BASE+"/handoff").statusCode()==404);f.validProof=true;
      ok(f.fetch(BASE+"/handoff","POST",Map.of(),true).statusCode()==405);
      ok(asked.size()==before);
      // Reading wrote nothing.
      ok(f.store.cases.get(new TriagePersistencePort.Scope(T,F,P,C)).revision()==2);
      var current=f.store.cases.get(new TriagePersistencePort.Scope(T,F,P,C));
      for(int n=0;n<120;n++){
        var command=new TriageCommand(UUID.randomUUID(),A,NOW.plusSeconds(n+2),current.revision(),"synthetic amendment");
        current=new TriageIntakeService().recordArrivalReason(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,current,command,"repeated correction");
      }
      f.store.seed(current);
      var page1=f.fetch(BASE+"/history");ok(page1.statusCode()==200&&page1.body().contains("\"nextAfterRevision\":100"));
      ok(page1.body().split("\"revision\":",-1).length-1==100);
      var page2=f.fetch(BASE+"/history?afterRevision=100");ok(page2.statusCode()==200&&page2.body().contains("\"nextAfterRevision\":null"));
      ok(page2.body().split("\"revision\":",-1).length-1==22);
      ok(f.fetch(BASE+"/history?afterRevision=122").body().contains("\"history\":[]"));
      ok(f.fetch(BASE+"/history?afterRevision=001").statusCode()==404);
      ok(f.fetch(BASE+"/history?afterRevision=1&afterRevision=2").statusCode()==404);
      f.failStore=true;var service=f.fetch(BASE);ok(service.statusCode()==503);f.notLeaking(service);
    }
    whatWasSavedIsReadBackAndTheDoctorsReadKeepsItsMembers();
    System.out.println("TRIAGE_READ_HTTP PASS assertions="+assertions);
  }
  /**
   * The nurse's read of a case (GET .../assessment) returns what the triage commands saved, every measurement with its identifier and its
   * correction links; the doctor's read by ticket is built by the same builder (TriageRecordView) and keeps exactly its members and its rule
   * (the latest version of each measurement). The case is written through the real gateway and coordinator on the atomic test store.
   */
  static void whatWasSavedIsReadBackAndTheDoctorsReadKeepsItsMembers()throws Exception{
    try(var f=new Fixture()){
      var scope=new TriagePersistencePort.Scope(T,F,P,C);
      var gateway=new TriageAuthenticatedCommandGateway(new TriageCommandCoordinator(f.store,TestPatientGates.ALLOW_ALL));
      UUID first=UUID.randomUUID(),correction=UUID.randomUUID(),addendum=UUID.randomUUID();
      var steps=new ArrayList<TriageAuthenticatedCommandGateway.Input>(List.of(
        TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_REASON","Synthetic arrival reason"),
        TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",TriageWorkflowBatchesTest.ST),
        TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL"),
        TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_BEGIN"),
        TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",new TriageCase.Observation(first,"pulse","72","/min",NOW.plusSeconds(4),A,null)),
        TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",new TriageCase.Observation(UUID.randomUUID(),"spo2","98","%",NOW.plusSeconds(5),A,null)),
        TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_CORRECTION",new TriageCase.Observation(correction,"pulse","76","/min",NOW.plusSeconds(6),A,first)),
        TriageAuthenticatedCommandGateway.Input.text("ASSESSMENT_NARRATIVE","Synthetic narrative"),
        TriageAuthenticatedCommandGateway.Input.text("MEASUREMENT_DECLINED","temperature"),
        TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST")));
      int revision=1;
      for(var step:steps)
        revision=gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,scope,new TriageCommand(UUID.randomUUID(),A,NOW.plusSeconds(revision+10),revision,"Synthetic rationale"),step).revision();
      revision=gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,scope,new TriageCommand(addendum,A,NOW.plusSeconds(revision+10),revision,"Synthetic rationale"),
        TriageAuthenticatedCommandGateway.Input.text("ASSESSMENT_ADDENDUM","Synthetic addendum")).revision();
      var stored=f.store.cases.get(scope);
      var receipts=new HashMap<>(f.store.receipts);var outbox=new HashMap<>(f.store.outbox);
      var record=f.fetch(BASE+"/assessment");ok(record.statusCode()==200);
      String body=record.body();
      ok(body.contains("\"caseId\":\""+C+"\",\"patientId\":\""+P+"\",\"stage\":\"ASSESSED\",\"revision\":"+revision+",\"signed\":true,\"arrivalReason\":\"Synthetic arrival reason\",\"narrative\":\"Synthetic narrative\",\"addenda\":[\"Synthetic addendum\"]"));
      ok(body.contains("\"declinedMeasurements\":[{\"code\":\"temperature\",\"reason\":\"Synthetic rationale\"}]"));
      // Every measurement, oldest first, as saved: the corrected one stays readable and each names the other.
      String original="{\"id\":\""+first+"\",\"code\":\"pulse\",\"value\":\"72\",\"unit\":\"/min\",\"takenAt\":\""+NOW.plusSeconds(4)+"\",\"recordedBy\":\""+A+"\",\"replaces\":null,\"replacedBy\":\""+correction+"\"}";
      String corrected="{\"id\":\""+correction+"\",\"code\":\"pulse\",\"value\":\"76\",\"unit\":\"/min\",\"takenAt\":\""+NOW.plusSeconds(6)+"\",\"recordedBy\":\""+A+"\",\"replaces\":\""+first+"\",\"replacedBy\":null}";
      ok(body.contains(original)&&body.contains(corrected)&&body.indexOf(original)<body.indexOf(corrected));
      ok(body.contains("\"code\":\"spo2\",\"value\":\"98\",\"unit\":\"%\"")&&body.split("\"recordedBy\":",-1).length-1==3);
      // Reading changed nothing: the case, the recorded commands and the outbox are as they were.
      ok(f.store.cases.get(scope)==stored&&f.store.receipts.equals(receipts)&&f.store.outbox.equals(outbox));
      // The doctor's read by ticket: the same builder, its own members, the latest version of each measurement and no identifiers.
      UUID visit=UUID.randomUUID();
      var forDoctor=TriageRecordView.forTicket(stored,P,visit);
      ok(new ArrayList<>(forDoctor.keySet()).equals(List.of("caseId","patientId","encounterId","signed","arrivalReason","narrative","addenda","declinedMeasurements","priorityCode","observations")));
      String doctor=ConsultationHttpHandler.json(forDoctor);
      ok(doctor.contains("\"encounterId\":\""+visit+"\"")&&doctor.contains("\"narrative\":\"Synthetic narrative\"")&&doctor.contains("\"addenda\":[\"Synthetic addendum\"]"));
      ok(doctor.contains("{\"code\":\"spo2\",\"value\":\"98\",\"unit\":\"%\",\"takenAt\":\""+NOW.plusSeconds(5)+"\"}")&&doctor.contains("{\"code\":\"pulse\",\"value\":\"76\",\"unit\":\"/min\",\"takenAt\":\""+NOW.plusSeconds(6)+"\"}"));
      ok(!doctor.contains("\"value\":\"72\"")&&!doctor.contains("\"id\"")&&!doctor.contains("recordedBy"));
      // The two reads answer the shared members alike.
      var forNurse=TriageRecordView.forCase(stored);
      for(String shared:List.of("caseId","patientId","signed","arrivalReason","narrative","addenda","declinedMeasurements","priorityCode"))ok(Objects.equals(forNurse.get(shared),forDoctor.get(shared)));
      // V508: the ticket triage writes carries the reason for the visit and the sign time, so the doctor's list reads no triage case.
      var request=new ConsultationJdbc.NewEntry(P,UUID.randomUUID(),"TRIAGE",C,null,null,false,"PAID");
      ok(request.reasonForVisit()==null&&request.triagedAt()==null);
      var sent=request.withTriage(stored);
      ok("Synthetic arrival reason".equals(sent.reasonForVisit()));
      ok(sent.triagedAt()!=null&&sent.triagedAt().equals(Instant.parse(stored.metadata().get("attestedAt"))));
      ok(sent.patient().equals(P)&&sent.triageCaseId().equals(C)&&"PAID".equals(sent.paymentState()));
      ok(request.withTriage(null)==request);
      // As the queue list writes them: present on every row, null when the ticket has none.
      String row=ConsultationHttpHandler.json(new LinkedHashMap<String,Object>(Map.of("reasonForVisit",sent.reasonForVisit())));
      ok(row.equals("{\"reasonForVisit\":\"Synthetic arrival reason\"}"));
      // One line, at most 200 characters, cut on a whole character; an unsigned case has no triage time; blank is no reason.
      var unsigned=new TriageCase(UUID.randomUUID(),stored.tenant(),stored.facility(),P,null,null,null,TriageCase.Stage.ARRIVED,1,null,null,null,false,false,false,
        NOW,null,Map.of(),Map.of("arrivalReason","Chest\r\n\tpain  "+"\uD83D\uDE00".repeat(250),"attestedAt",NOW.toString()),List.of());
      String kept=ConsultationJdbc.reasonForVisit(unsigned);
      ok(kept.startsWith("Chest pain \uD83D\uDE00")&&kept.endsWith("\u2026")&&kept.codePointCount(0,kept.length())==ConsultationJdbc.REASON_MAX);
      ok(ConsultationJdbc.triagedAt(unsigned)==null);
      var blank=new TriageCase(UUID.randomUUID(),stored.tenant(),stored.facility(),P,null,null,null,TriageCase.Stage.ARRIVED,1,null,null,null,false,false,false,
        NOW,null,Map.of(),Map.of("arrivalReason"," \n "),List.of());
      ok(ConsultationJdbc.reasonForVisit(blank)==null);
      // The complaint typed at triage comes first; how the patient arrived is never the reason of the visit.
      for(var note:Map.of("Arrived: Walking\nMain complaint: Fever\nSince: 2 days","Fever","Arriv\u00e9e : \u00c0 pied\nMotif principal : Toux","Toux").entrySet())
        ok(note.getValue().equals(TriageReadService.visitReason(Map.of("assessmentNarrative",note.getKey()))));
      ok(TriageReadService.visitReason(Map.of("assessmentNarrative","Arrived: Walking\nSince: 2 days"))==null);
      ok("Looks well".equals(TriageReadService.visitReason(Map.of("assessmentNarrative","Looks well\nWaiting"))));
      ok("Fever".equals(TriageReadService.visitReason(Map.of("arrivalReason","Cough","assessmentNarrative","Main complaint: Fever"))));
      ok("Cough".equals(TriageReadService.visitReason(Map.of("arrivalReason","Cough"))));
    }
  }
}
