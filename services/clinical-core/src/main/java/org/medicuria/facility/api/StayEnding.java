package org.medicuria.facility.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * What M04 asks of others when a stay ends or a discharge is taken back. Everything runs on the caller's connection, in the transaction that frees the
 * bed or records the death (also in the emergency room and at the records office); an exception undoes the whole step. The composition roots wire the implementations; {@link #NONE} does nothing (tests of the bed work alone).
 */
public interface StayEnding {
 /**
  * Ends the medicine orders of the stay with this reason: after a death every open order of the patient, otherwise the ward orders of this visit.
  * Orders to take home stay. Called when the bed is freed or the death is recorded, never when a discharge is only signed.
  */
 default void stopMedicines(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,boolean death,Instant now)throws SQLException{}
 /** After the commit: the warnings of the orders that go on are checked again. Must not throw. */
 default void afterCommit(TrustedAccessContext a,UUID patient){}
 /** Closes the visit; nothing to do when it is closed already. */
 default void closeVisit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,Instant now)throws SQLException{}
 /** A planned or signed discharge is taken back: the visit is open again. */
 default void reopenVisit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,String reason,Instant now)throws SQLException{}
 StayEnding NONE=new StayEnding(){};
 /** Medicines from one part, the visit from another. */
 static StayEnding of(StayEnding medicines,StayEnding visit){
  return new StayEnding(){
   @Override public void stopMedicines(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,boolean death,Instant now)throws SQLException{medicines.stopMedicines(c,a,command,patient,encounter,death,now);}
   @Override public void afterCommit(TrustedAccessContext a,UUID patient){medicines.afterCommit(a,patient);}
   @Override public void closeVisit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,Instant now)throws SQLException{visit.closeVisit(c,a,command,patient,encounter,now);}
   @Override public void reopenVisit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,String reason,Instant now)throws SQLException{visit.reopenVisit(c,a,command,patient,encounter,reason,now);}
  };
 }
}
