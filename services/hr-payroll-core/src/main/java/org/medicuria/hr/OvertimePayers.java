package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.net.URI;
import java.net.http.*;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.stream.Collectors;
import org.medicuria.hr.domain.Domain.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Whether anybody is there who may mark an overtime as paid: neither the person who worked it nor the one who authorised it may
 * ({@link TimeService#overtimePaid}), so with a single payroll officer nobody is left. Who holds which job is known by the identity service only,
 * so it is asked there with the secret of the leaving orders. It gives no right: the page tells which job an administrator can give.
 */
@Service
public class OvertimePayers {
 private static final System.Logger LOG=System.getLogger(OvertimePayers.class.getName());
 /** The jobs that prepare the payroll (m24:payroll_prepare in the job list). */
 static final List<String> JOBS=List.of("JOB_PAYROLL_OFFICER","JOB_HR_OFFICER");
 interface Holders{
  /** True when somebody other than these people holds one of the jobs today. Throws when the service gives no answer. */
  boolean anybodyElse(UUID cell,UUID facility,List<String> jobs,Collection<UUID> except)throws Exception;
 }
 private final Db db;private final Holders holders;
 @Autowired
 public OvertimePayers(Db db,JsonMapper json,@Value("${MEDICURIA_HR_SIGNIN_ORIGIN:}")String origin,@Value("${MEDICURIA_HR_SIGNIN_LEAVING_SECRET:}")String secret){
  this(db,origin.isBlank()||secret.isBlank()?null:over(origin,secret,json));
 }
 /** holders null: not configured; the page then names the jobs only. */
 OvertimePayers(Db db,Holders holders){this.db=db;this.holders=holders;}

 static Holders over(String origin,String secret,JsonMapper json){
  HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  String base=(origin.endsWith("/")?origin.substring(0,origin.length()-1):origin)+"/internal/workforce/job-held";
  return (cell,facility,jobs,except)->{
   String q="?cell_id="+cell+"&facility_id="+facility+"&jobs="+String.join(",",jobs)+"&except="+except.stream().map(UUID::toString).collect(Collectors.joining(","));
   HttpResponse<String> r=http.send(HttpRequest.newBuilder(URI.create(base+q)).timeout(Duration.ofSeconds(10)).header("Authorization","Bearer "+secret).GET().build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200)throw new IllegalStateException("sign_in_answer_"+r.statusCode());
   return read(json,r.body());
  };
 }
 static boolean read(JsonMapper json,String body){
  if(json.readValue(body,Object.class) instanceof Map<?,?> x&&x.get("held") instanceof Boolean held)return held;
  throw new IllegalStateException("sign_in_answer_unknown");
 }

 /** jobs: who may; somebodyCan: null when the identity service did not say. The question to it is asked outside the transaction. */
 public Map<String,Object> of(Actor a,UUID shift){
  a.require(Perm.ROSTER_READ);
  Map<String,Object> x=db.scoped(a,()->db.rows("SELECT s.user_ref,sh.overtime_authorized_by FROM medicuria_hr.roster_shifts sh JOIN medicuria_hr.staff s ON s.id=sh.staff_id WHERE sh.id=? AND sh.overtime",shift)
   .stream().findFirst().orElseThrow(()->new Violation("not_found")));
  Set<UUID> except=new LinkedHashSet<>();
  for(String k:List.of("userRef","overtimeAuthorizedBy"))if(x.get(k)!=null)except.add(UUID.fromString(x.get(k).toString()));
  Boolean can=null;
  if(holders!=null)try{can=holders.anybodyElse(a.cell(),a.facility(),JOBS,except);}
  catch(InterruptedException e){Thread.currentThread().interrupt();}
  catch(Exception e){LOG.log(System.Logger.Level.WARNING,"holders of the payroll jobs not read ("+e.getClass().getSimpleName()+")");}
  return m("jobs",JOBS,"somebodyCan",can);
 }

 /** Contract: contracts/openapi/medicuria-m24-hr-v1.yaml, overtimePayers. */
 @RestController
 @RequestMapping("/api/v1/hr")
 public static class Routes {
  private final OvertimePayers svc;private final Clock clock;
  public Routes(OvertimePayers svc,Clock clock){this.svc=svc;this.clock=clock;}
  @GetMapping("/overtime/{id}/payers") public ResponseEntity<Map<String,Object>> payers(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){
   return ResponseEntity.ok().header("Cache-Control","no-store").body(svc.of(Platform.actorFrom(j,clock.instant()),id));
  }
 }
}
