package org.medicuria.hr;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import org.medicuria.hr.ProfileService.ApprovedAccount;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Links each staff file to its sign-in account once the account is approved, so that "My profile" finds the person. Accounts live in the
 * identity database and staff files here, and the only hand-off was the browser of the person who approved: an account prepared at set-up, or
 * a browser closed too early, left the file without its account for good.
 *
 * <p>Every minute it asks the sign-in service for the approved accounts and links what is missing (ProfileService.linkApproved). It compares
 * states instead of following messages, so a lost answer, a restart or two running services change nothing. Logs counts and codes only.
 *
 * <p>Deployment values, the same as LeavingWorker: MEDICURIA_HR_SIGNIN_ORIGIN and MEDICURIA_HR_SIGNIN_LEAVING_SECRET. Without them nothing is
 * linked here and the waiting list of HR (Sign-in account links) stays the only way.
 */
@Component
@ConditionalOnProperty(name="medicuria.hr.account-link-worker.enabled",havingValue="true",matchIfMissing=true)
public class AccountLinkWorker implements SmartLifecycle {
 private static final System.Logger LOG=System.getLogger(AccountLinkWorker.class.getName());
 interface SignIn{ List<ApprovedAccount> approved()throws Exception; }

 private final ProfileService profiles;private final SignIn signIn;private final long pollMillis;
 private ScheduledExecutorService exec;private volatile boolean running;private String lastFault="";
 @Autowired
 public AccountLinkWorker(ProfileService profiles,JsonMapper json,@Value("${MEDICURIA_HR_SIGNIN_ORIGIN:}")String origin,@Value("${MEDICURIA_HR_SIGNIN_LEAVING_SECRET:}")String secret,
   @Value("${medicuria.hr.account-link-worker.poll-millis:60000}")long pollMillis){
  this(profiles,origin.isBlank()||secret.isBlank()?null:over(origin,secret,json),pollMillis);
 }
 /** signIn null: not configured, nothing is asked. */
 AccountLinkWorker(ProfileService profiles,SignIn signIn,long pollMillis){this.profiles=profiles;this.signIn=signIn;this.pollMillis=Math.max(1000,pollMillis);}

 /** Asks the sign-in service over HTTP. Any answer but 200 stops this pass; the next one starts again from the beginning. */
 static SignIn over(String origin,String secret,JsonMapper json){
  HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  URI at=URI.create((origin.endsWith("/")?origin.substring(0,origin.length()-1):origin)+"/internal/workforce/approved-accounts");
  return ()->{
   HttpResponse<String> r=http.send(HttpRequest.newBuilder(at).timeout(Duration.ofSeconds(15)).header("Authorization","Bearer "+secret).GET().build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200)throw new IllegalStateException("sign_in_answer_"+r.statusCode());
   return read(json,r.body());
  };
 }
 /** Anything that is not the agreed answer is refused as a whole: no file is linked from half an answer. */
 static List<ApprovedAccount> read(JsonMapper json,String body){
  if(!(json.readValue(body,Object.class) instanceof Map<?,?> m)||!(m.get("items") instanceof List<?> items))throw new IllegalStateException("sign_in_answer_unknown");
  UUID cell=ref(m.get("cell_id"));
  List<ApprovedAccount> out=new ArrayList<>();
  for(Object o:items){
   if(!(o instanceof Map<?,?> x)||!(x.get("staff_id") instanceof String id)||id.isBlank())throw new IllegalStateException("sign_in_answer_unknown");
   out.add(new ApprovedAccount(cell,ref(x.get("facility_id")),ref(x.get("user_ref")),id,ref(x.get("approved_by"))));
  }
  return out;
 }
 private static UUID ref(Object o){
  if(o instanceof String s)try{return UUID.fromString(s);}catch(IllegalArgumentException e){/* refused below */}
  throw new IllegalStateException("sign_in_answer_unknown");
 }

 /** One pass; the number of files linked. */
 public int runOnce()throws Exception{return signIn==null?0:profiles.linkApproved(signIn.approved());}

 @Override public synchronized void start(){
  if(running)return;
  running=true;
  if(signIn==null){LOG.log(System.Logger.Level.INFO,"account links: sign_in_not_configured");return;}
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m24-account-links");t.setDaemon(true);return t;});
  exec.scheduleWithFixedDelay(()->{
   try{int n=runOnce();lastFault="";if(n>0)LOG.log(System.Logger.Level.INFO,"account links: "+n+" staff file(s) linked");}
   catch(InterruptedException e){Thread.currentThread().interrupt();}
   catch(Exception e){
    // Said once, not every minute, while the sign-in service is away.
    String fault=e instanceof IllegalStateException&&e.getMessage()!=null&&e.getMessage().startsWith("sign_in_")?e.getMessage():e.getClass().getSimpleName();
    if(!fault.equals(lastFault))LOG.log(System.Logger.Level.WARNING,"account links not checked: "+fault);
    lastFault=fault;
   }
  },Math.min(pollMillis,15000),pollMillis,TimeUnit.MILLISECONDS);
 }
 @Override public synchronized void stop(){
  running=false;
  if(exec!=null){exec.shutdown();try{exec.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
 }
 @Override public boolean isRunning(){return running;}
}
