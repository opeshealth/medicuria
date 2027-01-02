package org.medicuria.pharmacy;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.medicuria.pharmacy.Domain.Actor;
import org.medicuria.pharmacy.Domain.Violation;

/**
 * The bill of a sale without a prescription, kept by billing (M19) and reached through its published API as the acting person. Prices, amounts and money
 * are billing's; M13 passes them on and stores none. The sale's own id is the key, so a question that got no answer is asked again and never makes a second bill.
 */
interface CounterSaleBilling {
 String NOT_PAID="NOT_PAID",PART_PAID="PART_PAID",PAID="PAID",CANCELLED="CANCELLED";
 /** No answer: nothing is known, ask again. */
 String UNAVAILABLE="counter_sale_billing_unavailable";
 /** Billing is up and refuses this person (right m19:counter_sale). */
 String NOT_ALLOWED="counter_sale_billing_not_allowed";
 /** Refusals of billing that this service acts on. */
 String PRICE_MISSING="counter_sale_price_missing",OFF="counter_sales_off",ALREADY_PAID="counter_sale_paid",
  /** The hospital wants two people to cancel an unpaid bill: it stays payable until billing says CANCELLED. */
  NEEDS_SECOND="counter_sale_cancel_needs_second_person";

 int TOGETHER=100;
 record Line(int lineNo,String productCode,String description,int quantity){}
 record Priced(int lineNo,Long unitPriceMinor,Long totalMinor){}
 /** cancellationAsked: a request to cancel this bill waits at billing for another person. */
 record Bill(String state,String invoiceId,String invoiceNumber,String currency,Long totalMinor,List<Priced> lines,boolean cancellationAsked){}

 /** False when this installation has no connection to billing: then nothing is sold at the counter. */
 boolean connected();
 /** Makes the bill, or answers the one that exists for this sale. Every refusal is a {@link Violation} with billing's own code. */
 Bill tell(Actor actor,UUID sale,String customerName,String customerPhone,List<Line> lines);
 /** The bill as it stands; null when billing knows no bill of this sale. */
 Bill read(Actor actor,UUID sale);
 /** The bills of many sales in one question, at most {@value #TOGETHER}; a sale billing says nothing usable about is left out. */
 Map<UUID,Bill> readAll(Actor actor,List<UUID> sales);
 /** Cancels an unpaid bill; null when there is none to cancel. Refused with {@link #ALREADY_PAID} once money was taken, and with {@link #NEEDS_SECOND}. */
 Bill cancel(Actor actor,UUID sale,String reason);

 CounterSaleBilling NONE=new CounterSaleBilling(){
  @Override public boolean connected(){return false;}
  @Override public Bill tell(Actor actor,UUID sale,String customerName,String customerPhone,List<Line> lines){throw new Violation(UNAVAILABLE);}
  @Override public Bill read(Actor actor,UUID sale){throw new Violation(UNAVAILABLE);}
  @Override public Map<UUID,Bill> readAll(Actor actor,List<UUID> sales){throw new Violation(UNAVAILABLE);}
  @Override public Bill cancel(Actor actor,UUID sale,String reason){throw new Violation(UNAVAILABLE);}
 };
}
