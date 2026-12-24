package org.medicuria.operations.billing;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.medicuria.operations.api.ManagementNotices;
import org.medicuria.operations.domain.WorkflowViolation;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Automatic charge capture that keeps failing is told to a person, not only written in the log: until it is repaired, services given to patients do not
 * reach the bill. One message for one fault, after it has lasted the time of the installation setting handOffs.lateAfterMinutes. A round without a failure
 * ends the fault; the next failure is a new one.
 */
@Component
public class CaptureFaults {
 /** What the person reads. The names of tables and errors stay in the log. */
 enum Link {
  SERVICES("FAULT_SERVICES","Services given are not reaching the bill / Des services rendus n’arrivent pas à la facturation",
   "The automatic capture of billable services (consultations, laboratory, imaging, medicines) has been failing. Until it is repaired, look at the services not billed yet before a patient leaves. Nothing is lost: what was missed is read again after the repair. "+
   "/ La saisie automatique des services facturables (consultations, laboratoire, imagerie, médicaments) échoue. Jusqu’à la réparation, vérifiez les services non facturés avant le départ du patient. Rien n’est perdu : ce qui manque est relu après la réparation."),
  STAYS("FAULT_STAYS","Bed days and ward services are not reaching the bill / Les journées et les soins d’hospitalisation n’arrivent pas à la facturation",
   "The automatic capture of stays (bed days, ward rounds, doses, procedures) has been failing. Until it is repaired, check the bill of an admitted patient before the discharge. Nothing is lost: what was missed is read again after the repair. "+
   "/ La saisie automatique des séjours (journées, visites, doses, actes) échoue. Jusqu’à la réparation, vérifiez la facture d’un patient hospitalisé avant sa sortie. Rien n’est perdu : ce qui manque est relu après la réparation.");
  final String key,title,body;
  Link(String key,String title,String body){this.key=key;this.title=title;this.body=body;}
 }
 /** Since when a link fails; null while it works. Kept in the database, so a restart neither forgets a fault nor tells it twice. */
 interface Memory{Instant since(UUID cell,UUID facility,String key);void keep(UUID cell,UUID facility,String key,Instant since);}

 private static final Logger LOG=LoggerFactory.getLogger(CaptureFaults.class);
 static final int DEFAULT_LATE_MINUTES=15;
 private final Memory memory;private final ManagementNotices notices;private final Clock clock;private final Duration late;
 private final Set<UUID> told=ConcurrentHashMap.newKeySet();
 @Autowired public CaptureFaults(BillingCore core,ManagementNotices notices,@Value("${MEDICURIA_HAND_OFF_LATE_MINUTES:}")String minutes){this(new Marks(core),notices,Clock.systemUTC(),late(minutes));}
 CaptureFaults(Memory memory,ManagementNotices notices,Clock clock,Duration late){this.memory=memory;this.notices=notices;this.clock=clock;this.late=late;}
 /** The setting the clinical and pharmacy services read too. A value outside 1..1440 is the default. */
 static Duration late(String raw){
  try{int n=Integer.parseInt(raw.trim());if(n>=1&&n<=1440)return Duration.ofMinutes(n);}catch(RuntimeException e){/* the default below */}
  return Duration.ofMinutes(DEFAULT_LATE_MINUTES);
 }
 /** The end of one round. Never throws: telling somebody must not stop the capture itself. */
 void round(UUID cell,UUID facility,Link link,boolean failed){
  try{
   Instant now=clock.instant(),since=memory.since(cell,facility,link.key);
   if(!failed){if(since!=null)memory.keep(cell,facility,link.key,null);return;}
   if(since==null){memory.keep(cell,facility,link.key,now);return;}
   if(now.isBefore(since.plus(late)))return;
   // Named after the fault, so every later round and every restart ask for the same message.
   UUID command=UUID.nameUUIDFromBytes(("m19-capture-fault|"+facility+"|"+link.key+"|"+since.toEpochMilli()).getBytes(StandardCharsets.UTF_8));
   if(told.contains(command))return;
   try{notices.tellManagement(ChargeCaptureService.principal(cell,facility),"M19",command,link.title,link.body);}
   // The message of this fault exists and has been read or delivered since.
   catch(WorkflowViolation e){if(!"idempotency_result_superseded".equals(e.getMessage()))throw e;}
   told.add(command);
  }catch(RuntimeException e){LOG.error("m19 capture fault of {} not told: {}",link.key,e.getClass().getSimpleName());}
 }
 /** Beside the reading marks of the capture (m19_capture_cursors), which this service alone writes. The epoch stands for "works": the runtime role may not delete a mark. */
 private record Marks(BillingCore core) implements Memory {
  @Override public Instant since(UUID cell,UUID facility,String key){
   var at=core.scoped(ChargeCaptureService.principal(cell,facility),()->core.jdbc.queryForList("SELECT captured_until FROM medicuria_operations.m19_capture_cursors WHERE cell_id=? AND facility_id=? AND source_kind=?",Timestamp.class,cell,facility,key));
   return at.isEmpty()||at.getFirst().toInstant().equals(Instant.EPOCH)?null:at.getFirst().toInstant();
  }
  @Override public void keep(UUID cell,UUID facility,String key,Instant since){
   Timestamp at=Timestamp.from(since==null?Instant.EPOCH:since);
   core.scoped(ChargeCaptureService.principal(cell,facility),()->core.jdbc.update("INSERT INTO medicuria_operations.m19_capture_cursors(cell_id,facility_id,source_kind,captured_until) VALUES(?,?,?,?) "+
    "ON CONFLICT(cell_id,facility_id,source_kind) DO UPDATE SET captured_until=EXCLUDED.captured_until",cell,facility,key,at));
  }
 }
}
