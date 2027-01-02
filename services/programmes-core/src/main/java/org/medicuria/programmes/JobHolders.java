package org.medicuria.programmes;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import org.medicuria.programmes.Domain.*;

/**
 * Asks staff sign-in whether anybody holds one of the picked jobs ({@link SecondJobs}): only the identity service knows it. The answer is yes or no, nobody is
 * named (contracts/openapi/medicuria-staff-signin-leaving-v1.yaml, jobHeld). Without a clear answer a pick is refused; BY_RIGHT never needs one.
 */
@Component
public class JobHolders {
 static final String NOBODY="picked_jobs_without_holder",UNREAD="job_holders_unavailable";
 private static final System.Logger LOG=System.getLogger(JobHolders.class.getName());
 /** Staff sign-in; a seam for the tests. Throws when there is no clear answer. */
 interface SignIn{boolean held(UUID cell,UUID facility,List<String> jobs)throws Exception;}
 private final SignIn signIn;
 @Autowired
 public JobHolders(JsonMapper json,@Value("${medicuria.programmes.signin-origin:}")String origin,@Value("${medicuria.programmes.signin-secret:}")String secret){
  this(origin.isBlank()||secret.isBlank()?null:over(origin,secret,json));
 }
 /** signIn null: not configured. */
 JobHolders(SignIn signIn){this.signIn=signIn;}
 private static SignIn over(String origin,String secret,JsonMapper json){
  HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build();
  String address=(origin.endsWith("/")?origin.substring(0,origin.length()-1):origin)+"/internal/workforce/job-held";
  return (cell,facility,jobs)->{
   var r=http.send(HttpRequest.newBuilder(URI.create(address+"?cell_id="+cell+"&facility_id="+facility+"&jobs="+String.join(",",jobs))).timeout(Duration.ofSeconds(5))
    .header("Authorization","Bearer "+secret).GET().build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()==200&&json.readValue(r.body(),Object.class) instanceof Map<?,?> body&&body.get("held") instanceof Boolean said)return said;
   throw new IllegalStateException("sign_in_answer_"+r.statusCode());
  };
 }
 /** Why this pick cannot be saved, or null. Call it outside a transaction: it waits for another service. */
 String refusal(Actor a,List<String> jobs){
  if(signIn==null)return UNREAD;
  try{return signIn.held(a.cell(),a.facility(),jobs)?null:NOBODY;}
  catch(InterruptedException e){Thread.currentThread().interrupt();return UNREAD;}
  catch(Exception e){LOG.log(System.Logger.Level.WARNING,"holders of the picked jobs not read ("+e.getClass().getSimpleName()+")");return UNREAD;}
 }
}
