package org.medicuria.doseadministration;

import java.util.*;
import org.medicuria.doseadministration.DoseAdministrationModel.Coded;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.medication.M30Content;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M09's content check over the active M30 formulary entry the order names. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * The order stays on its own version when a routine newer one is activated. A recalled version, or a later version that asks for existing orders to be reassessed, answers WITHDRAWN, so no further dose is given until the prescriber acts. An outage answers UNAVAILABLE.
 */
final class M30DoseContent implements FormularyPort {
 private final M30Content content;
 M30DoseContent(M30Content content){this.content=Objects.requireNonNull(content);}
 @Override public ContentStatus status(TrustedAccessContext a,Coded medication,String version){return decide(a,medication,version).status();}
 @Override public ContentDecision decide(TrustedAccessContext a,Coded medication,String version){
  try{
   return entry(content,a,medication,version).map(e->new ContentDecision(ContentStatus.APPROVED,List.of(e.pin()))).orElseGet(()->new ContentDecision(ContentStatus.WITHDRAWN,List.of()));
  }catch(SafetyRefused|IllegalArgumentException e){return new ContentDecision(ContentStatus.UNAVAILABLE,List.of());}
 }
 static Optional<M30Content.Entry> entry(M30Content content,TrustedAccessContext a,Coded medication,String version){
  if(medication==null||version==null||!MedicationDoseOrderAdapter.FORMULARY_SYSTEM.equals(medication.system()))throw new IllegalArgumentException("medication");
  return Optional.ofNullable(content.open(a).pinned(UUID.fromString(medication.code()),Long.parseLong(version)).entry());
 }
}
