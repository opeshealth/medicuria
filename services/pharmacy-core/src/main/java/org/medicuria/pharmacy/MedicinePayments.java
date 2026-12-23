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
 /** {@code paysLater}: the patients admitted now or whose last arrival was an emergency that pays later. */
 record Answer(Map<UUID,String> states,Set<UUID> paysLater){}
 /** The most prescriptions one question may carry. */
 int MOST=100;
 /** The answer for these prescriptions (or supplies) and patients, or null when billing did not answer. Never throws. */
 Answer read(Actor actor,List<UUID> refs,List<UUID> patients);

 /** Not connected: nothing waits for a payment nobody can confirm. */
 MedicinePayments NONE=(actor,refs,patients)->null;
}
