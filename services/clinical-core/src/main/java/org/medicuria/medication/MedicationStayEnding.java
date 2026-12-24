package org.medicuria.medication;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.api.StayEnding;
import org.medicuria.security.TrustedAccessContext;

/**
 * M08's part when a stay ends: the orders stop in the transaction that frees the bed. While M08 is switched off there is nothing to stop.
 * Called by the beds module: stopMedicines inside its transaction, afterCommit once the bed is free, to check the patient's other orders again.
 */
public final class MedicationStayEnding implements StayEnding {
 private final MedicationHttpHandler.ScopedConnections connections;private final MedicationHttpHandler.Services services;
 public MedicationStayEnding(MedicationHttpHandler.ScopedConnections connections,MedicationHttpHandler.Services services){this.connections=Objects.requireNonNull(connections);this.services=Objects.requireNonNull(services);}
 private MedicationJdbc orders(TrustedAccessContext a){return services.orders(connections.forActor(a));}
 @Override public void stopMedicines(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,boolean death,Instant now)throws SQLException{orders(a).stopForStay(c,a,command,patient,encounter,death,now);}
 @Override public void afterCommit(TrustedAccessContext a,UUID patient){orders(a).recheckOthers(a,UUID.randomUUID(),patient,null,Instant.now());}
}
