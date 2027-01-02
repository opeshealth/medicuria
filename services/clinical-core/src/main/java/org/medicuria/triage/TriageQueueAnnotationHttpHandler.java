package org.medicuria.triage;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import org.medicuria.http.*;
import java.io.IOException;
import java.net.URI;
import java.time.*;
import java.util.*;

/**
 * M03-S01 additive queue annotations and overdue-reassessment exposure. Two bounded, patient-scoped POST reads that sit BESIDE the pinned
 * eight-view worklist (whose response members are unchanged):
 * <ul><li>{@code /queue-annotations}: for explicit case IDs, wait duration, recorded priority code with its governed EN/FR labels, reassessment due time and overdue flag.</li>
 * <li>{@code /overdue-reassessments}: the same members, only for cases whose ACTIVE-policy reassessment interval has elapsed.</li></ul>
 * Labels and intervals come only from the maker-checker governed acuity policy. With no active policy the labels, due time and overdue flag are
 * null/false (no interval is ever assumed). Scope comes from the verified bearer; the caller supplies only case IDs. Not a facility-wide listing.
 */
public final class TriageQueueAnnotationHttpHandler implements HttpHandler {
  public record Route(UUID patient,boolean overdueOnly) {}
  private final BearerAdmission bearer;
  private final TriageCommandHttpHandler.ClinicalEvidenceSource proof;
  private final TriageAuthenticatedReadGateway reader;
  private final TriageAcuityPolicy.Source policies;
  private final Clock clock;
  public TriageQueueAnnotationHttpHandler(BearerAdmission bearer,TriageCommandHttpHandler.ClinicalEvidenceSource proof,
                                          TriageAuthenticatedReadGateway reader,TriageAcuityPolicy.Source policies,Clock clock){
    this.bearer=Objects.requireNonNull(bearer);this.proof=Objects.requireNonNull(proof);this.reader=Objects.requireNonNull(reader);
    this.policies=Objects.requireNonNull(policies);this.clock=Objects.requireNonNull(clock);
  }
  /** The patient and the view of the path, or null. */
  public static Route route(URI uri){
    if(uri==null||uri.getRawQuery()!=null||uri.getRawFragment()!=null)return null;
    String path=uri.getRawPath();
    if(path==null||!path.matches("/api/v1/triage/patients/[0-9a-f-]{36}/(queue-annotations|overdue-reassessments)"))return null;
    String[] p=path.split("/");
    try{return new Route(TriageCommandHttpHandler.uuid(p[5]),p[6].equals("overdue-reassessments"));}
    catch(IllegalArgumentException ex){return null;}
  }
  private static String quote(String s){return s==null?"null":TriageReadHttpHandler.quoteJson(s);}
  private static String entry(TriageReadService.Annotation a){
    String priority=a.priorityCode()==null?"null":"{\"code\":"+quote(a.priorityCode())+",\"rank\":"+(a.priorityRank()==null?"null":a.priorityRank())+
      ",\"labelEn\":"+quote(a.labelEn())+",\"labelFr\":"+quote(a.labelFr())+"}";
    return "{\"caseId\":"+quote(a.id().toString())+",\"stage\":"+quote(a.stage().name())+",\"revision\":"+a.revision()+
      ",\"arrivedAt\":"+quote(a.arrivedAt().toString())+",\"waitSeconds\":"+(a.waitSeconds()==null?"null":a.waitSeconds())+
      ",\"priority\":"+priority+",\"reassessmentDueAt\":"+quote(a.reassessmentDueAt()==null?null:a.reassessmentDueAt().toString())+
      ",\"overdue\":"+a.overdue()+"}";
  }
  private static void fail(HttpExchange x,int code,String reason,UUID request)throws IOException{
    ClinicalResponse.send(x,code,ClinicalResponse.problem(code,reason),request);
  }
  /** One request: route, headers, bearer, case ids, evidence for the patient, then the annotations. */
  @Override public void handle(HttpExchange x)throws IOException{
    UUID request=UUID.randomUUID();
    try{
      Route r=route(x.getRequestURI());if(r==null){fail(x,404,"not_found",request);return;}
      if(!"POST".equals(x.getRequestMethod())){fail(x,405,"invalid_request",request);return;}
      var h=x.getRequestHeaders();
      for(String forbidden:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
        if(h.containsKey(forbidden)){fail(x,400,"invalid_request",request);return;}
      if(h.get("Content-Type")==null||h.get("Content-Type").size()!=1||!"application/json".equalsIgnoreCase(h.getFirst("Content-Type"))){fail(x,415,"invalid_request",request);return;}
      if(h.containsKey("Accept")&&(h.get("Accept").size()!=1||!Set.of("application/json","*/*").contains(h.getFirst("Accept")))){fail(x,406,"invalid_request",request);return;}
      var len=h.get("Content-Length");if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")){fail(x,400,"invalid_request",request);return;}
      int declared=Integer.parseInt(len.get(0));if(declared>4096){fail(x,413,"invalid_request",request);return;}
      Instant now=clock.instant();var identity=bearer.admit(h,now);
      if(identity.isEmpty()){fail(x,401,"authentication_required",request);return;}
      byte[] bytes=x.getRequestBody().readNBytes(4097);if(bytes.length>4096){fail(x,413,"invalid_request",request);return;}
      if(bytes.length!=declared){fail(x,400,"invalid_request",request);return;}
      Map<String,Object> json=TriageStrictJson.parse(bytes);
      if(!json.containsKey("caseIds")||json.size()!=1)throw new IllegalArgumentException("invalid annotation arguments");
      if(!(json.get("caseIds") instanceof List<?> raw)||raw.isEmpty()||raw.size()>50)throw new IllegalArgumentException("invalid case list");
      List<UUID> ids=raw.stream().map(TriageCommandHttpHandler::uuid).toList();
      if(new HashSet<>(ids).size()!=ids.size())throw new IllegalArgumentException("duplicate case request");
      var evidence=proof.resolve(identity.get(),r.patient(),"triage:read",now);
      if(evidence==null||evidence.isEmpty()){fail(x,404,"not_found",request);return;}
      Optional<TriageAcuityPolicy> policy=policies.active(identity.get());
      var answer=reader.annotate(identity.get(),evidence.get(),r.patient(),ids,now,policy.orElse(null),r.overdueOnly());
      String head=policy.map(p->"{\"policy\":{\"policyId\":"+quote(p.policyId().toString())+",\"version\":"+p.version()+"},").orElse("{\"policy\":null,");
      ClinicalResponse.send(x,200,head+"\"cases\":["+String.join(",",answer.stream().map(TriageQueueAnnotationHttpHandler::entry).toList())+"]}",request);
    }catch(SecurityException ex){fail(x,404,"not_found",request);}
     catch(IllegalArgumentException ex){fail(x,422,"invalid_request",request);}
     catch(RuntimeException ex){org.medicuria.http.FailureLog.logFailure(ex);fail(x,503,"service_unavailable",request);}
  }
}
