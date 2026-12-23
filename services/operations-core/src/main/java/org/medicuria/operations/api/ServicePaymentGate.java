package org.medicuria.operations.api;

import java.util.UUID;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Payment before service for the services of this database (V1336): a planned procedure, a unit of blood, an ambulance trip. The module that gives the
 * service asks, billing (M19) answers, and the module stamps the ground on its own row in the same transaction; the database refuses the step without it.
 */
@FunctionalInterface
public interface ServicePaymentGate {
 String PROCEDURE="PROCEDURE",TRANSFUSION="TRANSFUSION",AMBULANCE="AMBULANCE";
 /** Why the service may be given. {@code state} is billing's word when it was asked; {@code reason} is there only when a person went on without payment. */
 record Ground(String basis,String state,String reason){}
 /**
  * Call inside the scoped transaction. {@code ref}: the reference billing charges; {@code patient}: null when nobody registered is to pay; {@code urgent}:
  * never waits. Refuses with payment_required or payment_price_missing unless the person gives a {@code reason}, and with invalid_payment_reason.
  */
 Ground ask(OperationWorkflow.Actor a,String kind,UUID ref,UUID patient,boolean urgent,String reason);
 /**
  * For a list: which of these services would be refused by {@link #ask} without a reason, with billing's word (NOT_PAID, PART_PAID, NO_PRICE, NOT_CHARGED).
  * Key: the reference billing charges; value: the patient. Emergency and admitted patients are never in the answer. Call outside a transaction. Refuses nothing.
  */
 default java.util.Map<UUID,String> waiting(OperationWorkflow.Actor a,String kind,java.util.Map<UUID,UUID> services){return java.util.Map.of();}
 /** Billing is not part of this process: nothing waits for a payment that nobody can confirm. */
 ServicePaymentGate UNCONNECTED=(a,kind,ref,patient,urgent,reason)->new Ground("BILLING_SILENT",null,null);
}
