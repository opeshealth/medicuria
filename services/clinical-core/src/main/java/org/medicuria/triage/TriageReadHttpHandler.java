package org.medicuria.triage;

import com.sun.net.httpserver.*;
import org.medicuria.http.*;
import org.medicuria.security.*;
import java.io.IOException;
import java.net.URI;
import java.time.*;
import java.util.*;

/** Opt-in patient-scoped GET transport; no production bootstrap/OIDC/RLS certification provided.
 * Never accepts caller-supplied tenant/facility/actor/clinical evidence. The case summary and the history hold no free text; the
 * assessment read returns what the nurse saved on the case (texts and measurements) under the same access rule; the handoff read says
 * where the patient stands for the doctor's queue. Every read here changes nothing.
 */
public final class TriageReadHttpHandler implements HttpHandler {
  /** {@code part}: null for the case summary, else "history", "handoff" or "assessment". */
  public record Route(UUID patient,UUID caseId,boolean history,int afterRevision,String part) {}
  /** Where the patient stands for the doctor's queue (ConsultationEligibility.handoff): the same three outcomes a signature answers with, and the live ticket's state when queued. */
  public record Handoff(String outcome,UUID pointId,String waitingReason,String ticketState){}
  @FunctionalInterface public interface HandoffSource { Handoff of(TrustedAccessContext actor,UUID patient,UUID caseId); }
  private volatile HandoffSource handoffs;
  /** Without it the handoff read is not served (404), as before the first delivery. */
  public TriageReadHttpHandler reportingHandoff(HandoffSource source){this.handoffs=source;return this;}
  static final int HISTORY_PAGE_SIZE=100;
  private final BearerAdmission admission;
  private final TriageCommandHttpHandler.ClinicalEvidenceSource evidence;
  private final TriageAuthenticatedReadGateway reader;
  private final Clock clock;
  public TriageReadHttpHandler(BearerAdmission admission,TriageCommandHttpHandler.ClinicalEvidenceSource evidence,
                               TriageAuthenticatedReadGateway reader,Clock clock){
    this.admission=Objects.requireNonNull(admission);this.evidence=Objects.requireNonNull(evidence);
    this.reader=Objects.requireNonNull(reader);this.clock=Objects.requireNonNull(clock);
  }
  /** The patient, the case and the part of the path, or null. */
  public static Route route(URI uri){
    if(uri==null||uri.getRawFragment()!=null)return null;
    String path=uri.getRawPath();if(path==null)return null;
    var matcher=java.util.regex.Pattern.compile("/api/v1/triage/patients/([0-9a-f-]{36})/cases/([0-9a-f-]{36})(/history|/handoff|/assessment)?").matcher(path);
    if(!matcher.matches())return null;
    try{
      var patient=UUID.fromString(matcher.group(1));var caseId=UUID.fromString(matcher.group(2));
      if(!patient.toString().equals(matcher.group(1))||!caseId.toString().equals(matcher.group(2)))return null;
      String part=matcher.group(3)==null?null:matcher.group(3).substring(1);
      boolean history="history".equals(part);int afterRevision=0;
      if(uri.getRawQuery()!=null){
        if(!history||!uri.getRawQuery().matches("afterRevision=(0|[1-9][0-9]{0,9})"))return null;
        afterRevision=Integer.parseInt(uri.getRawQuery().substring("afterRevision=".length()));
      }
      return new Route(patient,caseId,history,afterRevision,part);
    }catch(IllegalArgumentException ex){return null;}
  }
  /** The status to refuse this request with, or 0. A read carries no body and no scope header. */
  private static int validate(HttpExchange x){
    if(!"GET".equals(x.getRequestMethod()))return 405;
    var h=x.getRequestHeaders();
    for(String forbidden:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-Tenant-Id","X-Facility-Id",
      "X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
      if(h.containsKey(forbidden))return 400;
    if(h.containsKey("Content-Type"))return 400;
    var lengths=h.get("Content-Length");
    if(lengths!=null&&(lengths.size()!=1||!"0".equals(lengths.get(0))))return 400;
    var accept=h.get("Accept");
    if(accept!=null && (accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT))))return 406;
    return 0;
  }
  /** The value as a JSON string with every control character escaped; null as null. */
  static String quoteJson(String value){
    if(value==null)return "null";
    StringBuilder out=new StringBuilder("\"");
    for(int index=0;index<value.length();index++){
      char c=value.charAt(index);
      switch(c){
        case '"' -> out.append("\\\"");
        case '\\' -> out.append("\\\\");
        case '\n' -> out.append("\\n");
        case '\r' -> out.append("\\r");
        case '\t' -> out.append("\\t");
        default -> {if(c<0x20)out.append(String.format("\\u%04x",(int)c));else out.append(c);}
      }
    }
    return out.append('"').toString();
  }
  private static String safeId(UUID value){return value==null?"null":quoteJson(value.toString());}
  private static String summary(TriageReadService.Summary s){
    return "{\"caseId\":"+safeId(s.id())+",\"stage\":\""+s.stage().name()+"\",\"revision\":"+s.revision()+
      ",\"station\":"+safeId(s.station())+",\"assignee\":"+safeId(s.assignee())+
      ",\"arrivedAt\":\""+s.arrivedAt()+"\",\"paused\":"+s.paused()+
      ",\"safetyHold\":"+s.safetyHold()+",\"manualEscalation\":"+s.manuallyEscalated()+"}";
  }
  private static String history(TriageCase.Change change){
    return "{\"revision\":"+change.revision()+",\"operation\":"+quoteJson(change.operation())+
       ",\"occurredAt\":"+quoteJson(change.at().toString())+",\"digest\":"+quoteJson(change.digest())+"}";
  }
  /** One request: route, headers, bearer, evidence for the patient, then the part that was asked for. */
  @Override public void handle(HttpExchange x)throws IOException{
    UUID requestId=UUID.randomUUID();
    try{
      Route r=route(x.getRequestURI());if(r==null){reply(x,404,"not_found",requestId);return;}
      int invalid=validate(x);if(invalid!=0){reply(x,invalid,"invalid_request",requestId);return;}
      Instant now=clock.instant();var actor=admission.admit(x.getRequestHeaders(),now);
      if(actor.isEmpty()){reply(x,401,"authentication_required",requestId);return;}
      var proof=evidence.resolve(actor.get(),r.patient(),"triage:read",now);
      if(proof==null||proof.isEmpty()){reply(x,404,"not_found",requestId);return;}
      if("assessment".equals(r.part())){
        // What is saved on the case, under the rule of the case summary. Built by the builder of the doctor's read by ticket (TriageRecordView).
        ClinicalResponse.send(x,200,ConsultationHttpHandler.json(TriageRecordView.forCase(reader.readCase(actor.get(),proof.get(),r.patient(),r.caseId(),now))),requestId);
        return;
      }
      if("handoff".equals(r.part())){
        var source=handoffs;
        if(source==null){reply(x,404,"not_found",requestId);return;}
        // The case is read first, under the rule of the case summary: a case the caller may not read is answered 404 before the queue is looked at.
        reader.read(actor.get(),proof.get(),r.patient(),List.of(r.caseId()),TriageAuthenticatedReadGateway.View.CASE_SUMMARY,now,null,null);
        ClinicalResponse.send(x,200,handoff(source.of(actor.get(),r.patient(),r.caseId())),requestId);
        return;
      }
      var view=r.history()?TriageAuthenticatedReadGateway.View.CASE_HISTORY:TriageAuthenticatedReadGateway.View.CASE_SUMMARY;
      var response=reader.read(actor.get(),proof.get(),r.patient(),List.of(r.caseId()),view,now,null,null);
      String payload;
      if(r.history()){
        var page=response.history().stream().filter(e->e.revision()>r.afterRevision()).limit(HISTORY_PAGE_SIZE+1L).toList();
        boolean more=page.size()>HISTORY_PAGE_SIZE;
        var visible=more?page.subList(0,HISTORY_PAGE_SIZE):page;
        int next=more?(int)visible.get(visible.size()-1).revision():0;
        payload="{\"history\":["+String.join(",",visible.stream().map(TriageReadHttpHandler::history).toList())+
           "],\"nextAfterRevision\":"+(more?String.valueOf(next):"null")+"}";
      }else payload="{\"case\":"+summary(response.summaries().get(0))+"}";
      ClinicalResponse.send(x,200,payload,requestId);
    }catch(SecurityException ex){reply(x,404,"not_found",requestId);}
     catch(IllegalArgumentException ex){reply(x,400,"invalid_request",requestId);}
     catch(RuntimeException ex){org.medicuria.http.FailureLog.logFailure(ex);reply(x,503,"service_unavailable",requestId);}
  }
  /** The handoff member is written as the answer to a signature writes it (TriageCommandHttpHandler); ticketState is null unless the patient is queued. */
  static String handoff(Handoff h){
    if(h==null||!Set.of("QUEUED","HELD","CONSULTED","NONE").contains(h.outcome()))throw new IllegalStateException("handoff unavailable");
    boolean queued="QUEUED".equals(h.outcome());
    if(queued&&(h.ticketState()==null||!Set.of("WAITING","CALLED","IN_CONSULTATION").contains(h.ticketState())))throw new IllegalStateException("handoff unavailable");
    return "{\"handoff\":{\"outcome\":\""+h.outcome()+"\",\"pointId\":"+safeId(h.pointId())
      +("HELD".equals(h.outcome())&&h.waitingReason()!=null&&h.waitingReason().matches("[A-Z_]{2,40}")?",\"waitingReason\":\""+h.waitingReason()+"\"":"")+"}"
      +",\"ticketState\":"+(queued?"\""+h.ticketState()+"\"":"null")+"}";
  }
  private static void reply(HttpExchange x,int code,String reason,UUID id)throws IOException{
    ClinicalResponse.send(x,code,ClinicalResponse.problem(code,reason),id);
  }
}
