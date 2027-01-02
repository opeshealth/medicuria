package org.medicuria.auditcore;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import org.medicuria.auditcore.Rules.*;

/**
 * Who holds the jobs picked for the review (m34.audit.reviewJobs) is known by the identity service only. This service has no login there: it asks staff
 * sign-in with a secret of its own, as the HR service does (contracts/openapi/medicuria-staff-signin-audit-v1.yaml). After a pick is saved a copy goes there
 * too, so that the administrators are warned when its last holder leaves. The copy is sent in the background and tried again every minute until it is taken.
 */
@Component
public class ReviewHolders implements DisposableBean {
 static final String NOBODY="picked_jobs_without_holder",UNREAD="job_holders_unavailable";
 private static final System.Logger LOG=System.getLogger(ReviewHolders.class.getName());
 private static final int RETRY_SECONDS=60;
 /** Staff sign-in; a seam for the tests. Both throw when there is no clear answer. */
 interface SignIn{
  boolean held(UUID cell,UUID facility,List<String> jobs)throws Exception;
  void note(UUID cell,UUID facility,List<String> jobs)throws Exception;
 }
 private record Place(UUID cell,UUID facility){}
 private record Pick(int version,List<String> jobs){}
 private final SignIn signIn;private final ScheduledExecutorService sender;
 private final Map<Place,Pick> waiting=new ConcurrentHashMap<>(),sent=new ConcurrentHashMap<>();

 @Autowired
 public ReviewHolders(JsonMapper json,@Value("${medicuria.audit.signin-origin:}")String origin,@Value("${medicuria.audit.signin-secret:}")String secret){
  this(origin.isBlank()||secret.isBlank()?null:over(origin,secret,json));
  if(signIn!=null)sender.scheduleWithFixedDelay(this::send,RETRY_SECONDS,RETRY_SECONDS,TimeUnit.SECONDS);
 }
 /** signIn null: not configured. A pick of jobs is then refused as unreadable, BY_RIGHT is not. */
 ReviewHolders(SignIn signIn){
  this.signIn=signIn;
  sender=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"review-pick-copy");t.setDaemon(true);return t;});
 }
 @Override public void destroy(){sender.shutdownNow();}

 static SignIn over(String origin,String secret,JsonMapper json){
  HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build();
  URI address=URI.create((origin.endsWith("/")?origin.substring(0,origin.length()-1):origin)+"/internal/workforce/audit-reviewers");
  return new SignIn(){
   private String form(UUID cell,UUID facility,List<String> jobs){return "cell_id="+cell+"&facility_id="+facility+"&jobs="+String.join(",",jobs);}
   /** Shorter than the web server waits for this service, so that the page gets the answer and not a lost connection. */
   private boolean yes(HttpRequest.Builder q,String name)throws Exception{
    var r=http.send(q.timeout(Duration.ofSeconds(5)).header("Authorization","Bearer "+secret).build(),HttpResponse.BodyHandlers.ofString());
    if(r.statusCode()==200&&json.readValue(r.body(),Object.class) instanceof Map<?,?> body&&body.get(name) instanceof Boolean said)return said;
    throw new IllegalStateException("sign_in_answer_"+r.statusCode());
   }
   @Override public boolean held(UUID cell,UUID facility,List<String> jobs)throws Exception{
    return yes(HttpRequest.newBuilder(URI.create(address+"?"+form(cell,facility,jobs))).GET(),"held");
   }
   @Override public void note(UUID cell,UUID facility,List<String> jobs)throws Exception{
    if(!yes(HttpRequest.newBuilder(address).header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form(cell,facility,jobs))),"noted"))
     throw new IllegalStateException("sign_in_did_not_note");
   }
  };
 }

 /** Why this pick cannot be saved, or null. BY_RIGHT always can. Call it outside a transaction: it waits for another service. */
 String refusal(Actor actor,List<String> jobs){
  if(jobs.contains(ReviewJobs.BY_RIGHT))return null;
  if(signIn==null)return UNREAD;
  try{return signIn.held(actor.cell(),actor.facility(),jobs)?null:NOBODY;}
  catch(InterruptedException e){Thread.currentThread().interrupt();return UNREAD;}
  catch(Exception e){LOG.log(System.Logger.Level.WARNING,"holders of the review jobs not read ("+e.getClass().getSimpleName()+")");return UNREAD;}
 }
 /** Leaves the pick in force with staff sign-in, in the background. An older version never replaces a newer one. */
 void keep(Actor actor,int version,List<String> jobs){
  if(signIn==null)return;
  Place place=new Place(actor.cell(),actor.facility());Pick last=sent.get(place);
  if(last!=null&&last.version()>=version)return;
  waiting.merge(place,new Pick(version,jobs.contains(ReviewJobs.BY_RIGHT)?List.of():jobs),(a,b)->b.version()>a.version()?b:a);
  try{sender.execute(this::send);}catch(RejectedExecutionException e){/* the service is stopping; the next start sends it */}
 }
 /** Runs on the one sender thread only. What is not taken stays waiting. */
 void send(){
  waiting.forEach((place,pick)->{
   try{signIn.note(place.cell(),place.facility(),pick.jobs());sent.put(place,pick);waiting.remove(place,pick);}
   catch(InterruptedException e){Thread.currentThread().interrupt();}
   catch(Exception e){LOG.log(System.Logger.Level.WARNING,"copy of the review jobs not taken, tried again ("+e.getClass().getSimpleName()+")");}
  });
 }
}
