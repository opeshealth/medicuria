package org.medicuria.programmes;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.medicuria.programmes.Domain.*;

/**
 * Moves the exchange of each facility without a person: send, read feedback, acknowledge, reconcile. The intervals are facility settings and are read on each tick.
 * Message leases make a second replica safe.
 */
@Component
public class Worker {
 private static final Logger LOG=LoggerFactory.getLogger(Worker.class);
 private final Db db;private final Exchange exchange;private final HealthIds healthIds;private final IdentityMerges merges;private final CertificateAlerts certificates;private final boolean enabled;
 private final Map<String,Instant> last=new ConcurrentHashMap<>();
 public Worker(Db db,Exchange exchange,HealthIds healthIds,IdentityMerges merges,CertificateAlerts certificates,@Value("${medicuria.programmes.worker-enabled}")boolean enabled){this.certificates=certificates;this.db=db;this.exchange=exchange;this.healthIds=healthIds;this.merges=merges;this.enabled=enabled;}

 /** One pass over every facility. Each job has its own rhythm, and a fault in one facility does not stop the others. */
 @Scheduled(fixedDelay=5000,initialDelay=15000)
 public void tick(){
  if(!enabled)return;
  List<UUID[]> scopes;
  try{scopes=db.jdbc.query("SELECT cell_id,facility_id FROM medicuria_programmes.worker_scopes ORDER BY 2",(r,n)->new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)});}
  catch(RuntimeException e){LOG.warn("programmes worker: database unavailable ({})",e.getClass().getSimpleName());return;}
  for(UUID[] s:scopes){
   Actor a=Actor.worker(s[0],s[1]);
   try{
    var set=db.scoped(a,()->FacilitySettings.current(db));
    step(s[1],"send",set.get("send_interval_seconds"),()->exchange.send(a));
    step(s[1],"health-ids",set.get("send_interval_seconds"),()->healthIds.sendRequests(a));
    step(s[1],"feedback",set.get("feedback_interval_seconds"),()->{exchange.receive(a);merges.applyDecisions(a);exchange.pollReceipts(a);exchange.acknowledge(a);});
    step(s[1],"certificate",900,()->certificates.check(a));
    step(s[1],"reconcile",Math.min(3600,set.get("reconcile_interval_hours")*900),()->exchange.autoReconcile(a));
   }catch(RuntimeException e){LOG.warn("programmes worker: facility {} pass failed ({})",s[1],e instanceof Violation v?v.code():e.getClass().getSimpleName());}
  }
 }
 /** Runs a job when its time has come. The time is noted before the job runs, so a failing job also waits for its next turn. */
 private void step(UUID facility,String name,long seconds,Runnable work){
  String key=facility+name;Instant now=db.clock.instant(),before=last.get(key);
  if(before!=null&&before.plusSeconds(seconds).isAfter(now))return;
  last.put(key,now);
  try{work.run();}catch(RuntimeException e){LOG.warn("programmes worker: {} of facility {} failed ({})",name,facility,e instanceof Violation v?v.code():e.getClass().getSimpleName());}
 }

 @Configuration(proxyBeanMethods=false)
 static class Consent {
  /** No M32 question is connected yet, so a consent-based dataset waits with consent_unavailable. Statutory datasets do not ask. */
  @Bean @ConditionalOnMissingBean Exchange.ConsentPort programmeConsent(){return (a,subject,dataset,purpose)->Exchange.ConsentPort.Answer.UNAVAILABLE;}
 }
}
