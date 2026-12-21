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

 /** What billing gave back to the patient for a claim written off: the total of the payer shares released (0 when no live share carries the claim) and billing's reference. */
 record ClaimRelease(long releasedMinor,String postingRef){}
 /**
  * A refused claim is given up: the payer share allocated to it goes back to what the patient owes. Idempotent on commandId, and a share already
  * released is never released twice. Default: refused, so an adapter that does not offer it can never close a claim with its share left behind.
  */
 default ClaimRelease releaseClaim(UUID cell,UUID facility,UUID claimId,String reason,UUID commandId){throw new InsuranceApplication.Problem("billing_ledger_unavailable");}

 final class Unavailable implements BillingLedgerPort{
  @Override public EncounterCharges chargesForEncounter(UUID c,UUID f,UUID e){throw new InsuranceApplication.Problem("billing_ledger_unavailable");}
  @Override public String postPayerSettlement(UUID c,UUID f,UUID claim,long a,String cur,String p,UUID cmd){throw new InsuranceApplication.Problem("billing_ledger_unavailable");}
 }
}
