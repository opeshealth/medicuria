package org.medicuria.registration.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * Told when the records office marks a patient as deceased, or takes that mark back. Registration calls it; the composition roots wire the module that
 * holds the medicine orders. A mark taken back never starts an order again.
 */
public interface RecordedDeaths {
 RecordedDeaths NONE=new RecordedDeaths(){
  @Override public void stopOrders(Connection c,TrustedAccessContext a,UUID command,UUID patient,Instant now){}
  @Override public void committed(TrustedAccessContext a,UUID patient){}
 };
 /** In the transaction of the mark, after it was written: every open medicine order of the patient stops. An exception undoes the mark too. */
 void stopOrders(Connection c,TrustedAccessContext a,UUID command,UUID patient,Instant now) throws SQLException;
 /** Right after the commit. Must not throw. */
 void committed(TrustedAccessContext a,UUID patient);
}
