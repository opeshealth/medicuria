package org.medicuria.registration.api;

import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import org.medicuria.registration.PatientAttributeService;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01 public read for other modules: the registered phone of patients (the newest active own number, as on the reception Patients list).
 * The numbers are sealed in M01 and opened inside the caller's tenant and facility (FORCE RLS). They are answered only to a caller holding
 * patient:attribute-read, and only for patients in that caller's care scope; everyone else gets no entry. Nothing may be copied into another
 * module's tables: read it for the person who is looking.
 */
@FunctionalInterface public interface PatientPhoneReads {
 /** Phone by patient. A patient without a number, or one this caller may not read, has no entry. */
 Map<UUID,String> phones(TrustedAccessContext caller,Collection<UUID> patients,Instant now);

 /** Not wired: nobody sees a phone. */
 PatientPhoneReads NONE=(caller,patients,now)->Map.of();
 /** The bound of one {@link PatientAttributeService#primaryPhones} read. */
 int PAGE=100;

 /** Reads through the attribute service, one page at a time. Without patient:attribute-read, or for a patient out of scope, there is simply no entry. */
 static PatientPhoneReads over(Function<TrustedAccessContext,PatientAttributeService> store){
  Objects.requireNonNull(store);
  return (caller,patients,now)->{
   if(!caller.capabilities().contains(PatientAttributeService.READ))return Map.of();
   List<UUID> ids=patients.stream().filter(p->p!=null&&caller.permittedPatientIds().contains(p)).distinct().toList();
   if(ids.isEmpty())return Map.of();
   var service=store.apply(caller);
   Map<UUID,String> out=new HashMap<>();
   for(int i=0;i<ids.size();i+=PAGE)out.putAll(service.primaryPhones(caller,ids.subList(i,Math.min(ids.size(),i+PAGE)),now));
   return out;
  };
 }
}
