package org.medicuria.insurance;

import java.util.List;
import java.util.UUID;

/**
 * The ONLY seam between M20 and M19 Billing. M20 owns no charge model: claim amounts are copied from this port at preparation time and
 * settlements are posted back through it. M19 is built separately; its adapter implements this interface. Until one is supplied the
 * default fails closed ("billing_ledger_unavailable") so no claim line or amount can be invented.
 */
public interface BillingLedgerPort {
 record Charge(UUID chargeId,String codeSystem,String code,String description,int quantity,long unitMinor,long totalMinor){
  public Charge{
   if(chargeId==null||codeSystem==null||code==null||quantity<=0||unitMinor<0||totalMinor<0||(long)quantity*unitMinor!=totalMinor)
    throw new InsuranceApplication.Problem("billing_ledger_invalid_charge");
  }
 }
 record EncounterCharges(String currency,String snapshotRef,List<Charge> charges){}
 /** Itemised, finalised charges the encounter owes to a third-party payer, as a stable snapshot. */
 EncounterCharges chargesForEncounter(UUID cell,UUID facility,UUID encounterRef);
 /** Idempotent on commandId. Returns the ledger posting reference. */
 String postPayerSettlement(UUID cell,UUID facility,UUID claimId,long amountMinor,String currency,String paymentRef,UUID commandId);

 final class Unavailable implements BillingLedgerPort{
  @Override public EncounterCharges chargesForEncounter(UUID c,UUID f,UUID e){throw new InsuranceApplication.Problem("billing_ledger_unavailable");}
  @Override public String postPayerSettlement(UUID c,UUID f,UUID claim,long a,String cur,String p,UUID cmd){throw new InsuranceApplication.Problem("billing_ledger_unavailable");}
 }
}
