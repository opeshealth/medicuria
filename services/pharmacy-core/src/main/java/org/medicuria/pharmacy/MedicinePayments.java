package org.medicuria.pharmacy;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.medicuria.pharmacy.Domain.Actor;

/** Whether prescriptions are paid, asked of billing (M19) through its published API as the acting person. The state only: M13 never holds an amount. */
interface MedicinePayments {
 /** The states billing answers; {@link #UNKNOWN} is this service's own word for "billing did not answer". */
 Set<String> SETTLED=Set.of("PAID","INSURED","EXEMPT"),STATES=Set.of("PAID","PART_PAID","NOT_PAID","INSURED","EXEMPT","NO_PRICE","NOT_CHARGED");
 String UNKNOWN="UNKNOWN";
 /** {@code paysLater}: the patients admitted now or an emergency, and the prescriptions ordered during an emergency (by their reference). */
 /** {@code laterKnown} false: billing could not say who pays later; the medication service is asked instead ({@link ReleaseAuthority#paysLater}). */
 record Answer(Map<UUID,String> states,Set<UUID> paysLater,boolean laterKnown){
  Answer(Map<UUID,String> states,Set<UUID> paysLater){this(states,paysLater,true);}
  /** With the medication service's word for this patient; null when that service could not say it either. */
  Answer with(UUID patient,Boolean later){
   if(later==null)return this;
   Set<UUID> who=new java.util.HashSet<>(paysLater);
   if(later)who.add(patient);
   return new Answer(states,who,true);
  }
  boolean later(UUID patient,java.util.Collection<UUID> refs){return paysLater.contains(patient)||refs.stream().anyMatch(r->r!=null&&paysLater.contains(r));}
 }
 /** The most prescriptions one question may carry. */
 int MOST=100;
 /** The answer for these prescriptions (or supplies) and patients, or null when billing is down. Billing that is up and refuses has confirmed no payment: no state, laterKnown false. Never throws. */
 Answer read(Actor actor,List<UUID> refs,List<UUID> patients);

 /** Not connected: nothing waits for a payment nobody can confirm. */
 MedicinePayments NONE=(actor,refs,patients)->null;
}
