package org.medicuria.hr;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import org.medicuria.hr.domain.Domain.Violation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/**
 * Carries out what is due for people who leave (LeavingService, V1539): works out the end of cases approved elsewhere, ends the employment
 * after the last day, and hands the closure of the sign-in to the sign-in service. The orders are rows written in the transaction of the
 * decision; a try that fails or gets no answer is made again (15 seconds, then longer, at most every 15 minutes) until the service answers.
 * The same for a suspension and its end, and for approved changes whose day has come (AccessOrders, V1551).
 * Several HR services may run: an order is taken for one try at a time, and the sign-in service answers a repeated order with its first answer.
 * Logs counts and codes only, never a person.
 *
 * <p>Deployment values: MEDICURIA_HR_SIGNIN_ORIGIN (for example http://staff-signin:8095) and MEDICURIA_HR_SIGNIN_LEAVING_SECRET (the same
 * value as MEDICURIA_SIGNIN_LEAVING_SECRET). Without them every due order stays open with sign_in_not_configured, and the screens say
 * "access not closed yet".
 */
@Component
@ConditionalOnProperty(name="medicuria.hr.leaving-worker.enabled",havingValue="true",matchIfMissing=true)
public class LeavingWorker implements SmartLifecycle {
 private static final System.Logger LOG=System.getLogger(LeavingWorker.class.getName());
 private static final Set<String> TAKEN=Set.of("SUSPENDED","CLOSED","LOCKED","NO_SIGN_IN");
 /** One try of one order: the sign-in service's answer, or an error code. */
 interface SignIn{ String send(LeavingService.Order o)throws Exception; }
 /** The service answered, but did not do it. */
 static final class Refused extends Exception{Refused(String code){super(code,null,false,false);}}

 private final LeavingService leaving;private final AccessOrders access;private final SignIn signIn;private final long pollMillis;
 private ScheduledExecutorService exec;private volatile boolean running;
 @Autowired
 public LeavingWorker(LeavingService leaving,AccessOrders access,@Value("${MEDICURIA_HR_SIGNIN_ORIGIN:}")String origin,@Value("${MEDICURIA_HR_SIGNIN_LEAVING_SECRET:}")String secret,
   @Value("${medicuria.hr.leaving-worker.poll-millis:15000}")long pollMillis){
  this(leaving,access,over(origin,secret),pollMillis);
 }
 LeavingWorker(LeavingService leaving,AccessOrders access,SignIn signIn,long pollMillis){this.leaving=leaving;this.access=access;this.signIn=signIn;this.pollMillis=Math.max(1000,pollMillis);}

 /**
  * Sends an order as a form to the sign-in service and returns its status word. Without a configured address every order fails with
  * sign_in_not_configured and stays open.
  */
 static SignIn over(String origin,String secret){
  if(origin.isBlank()||secret.isBlank())return o->{throw new Refused("sign_in_not_configured");};
  HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  String base=origin.endsWith("/")?origin.substring(0,origin.length()-1):origin;
  return o->{
   Map<String,String> f=new LinkedHashMap<>();
   f.put("cell_id",o.cell().toString());f.put("facility_id",o.facility().toString());f.put("action",o.action());f.put("authorised_by",o.authorisedBy().toString());
   if(o.userRef()!=null)f.put("user_ref",o.userRef().toString());
   if(o.staffId()!=null)f.put("staff_id",o.staffId());
   StringJoiner form=new StringJoiner("&");f.forEach((k,v)->form.add(k+"="+URLEncoder.encode(v,StandardCharsets.UTF_8)));
   HttpResponse<String> r=http.send(HttpRequest.newBuilder(URI.create(base+"/internal/workforce/leavings/"+o.id())).timeout(Duration.ofSeconds(15))
    .header("Authorization","Bearer "+secret).header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form.toString())).build(),HttpResponse.BodyHandlers.ofString());
   var m=java.util.regex.Pattern.compile("\"(status|error)\"\\s*:\\s*\"([A-Za-z_]{2,40})\"").matcher(r.body());
   String key=m.find()?m.group(1):"",code=key.isEmpty()?"":m.group(2);
   if(r.statusCode()==200&&key.equals("status"))return code;
   throw new Refused(key.equals("error")?code:"sign_in_answer_"+r.statusCode());
  };
 }

 /** One pass. Each piece stands alone: a failure of one person never holds up the next. */
 public int runOnce(){
  int done=0;
  for(LeavingService.Work w:leaving.due(50)){
   try{
    switch(w.kind()){
     case "PLAN"->leaving.planDue(w);
     case "END"->leaving.endDue(w);
     case "CHANGE"->access.changeDue(w);
     case "ACCESS"->send(access.claim(w),x->access.answered(w,x),x->access.failed(w,x));
     default->send(leaving.claim(w),x->leaving.answered(w,x),x->leaving.failed(w,x));
    }
    done++;
   }catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"leaving step "+w.kind()+" failed: "+(e instanceof Violation v?v.code():e.getClass().getSimpleName()));}
  }
  return done;
 }
 /** Sends one claimed order. Only the answer that fits the action counts as done; any other result leaves the order open for the next try. */
 private void send(Optional<LeavingService.Order> o,Consumer<String> answered,Consumer<String> failed){
  if(o.isEmpty())return;
  try{
   String answer=signIn.send(o.get());
   boolean right="REOPEN".equals(o.get().action())?"REOPEN_PROPOSED".equals(answer):TAKEN.contains(answer)&&!("CLOSE".equals(o.get().action())&&"SUSPENDED".equals(answer));
   if(right)answered.accept(answer);else failed.accept("sign_in_answer_unknown");
  }catch(Refused e){failed.accept(e.getMessage());
  }catch(InterruptedException e){Thread.currentThread().interrupt();failed.accept("sign_in_unreachable");
  }catch(Exception e){failed.accept("sign_in_unreachable");}
 }

 @Override public synchronized void start(){
  if(running)return;
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m24-leaving");t.setDaemon(true);return t;});
  exec.scheduleWithFixedDelay(()->{
   try{int n=runOnce();if(n>0)LOG.log(System.Logger.Level.INFO,"leaving pass: "+n+" step(s)");}
   catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"leaving pass failed: "+e.getClass().getSimpleName());}
  },pollMillis,pollMillis,TimeUnit.MILLISECONDS);
  running=true;
 }
 @Override public synchronized void stop(){
  running=false;
  if(exec!=null){exec.shutdown();try{exec.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
 }
 @Override public boolean isRunning(){return running;}
}
