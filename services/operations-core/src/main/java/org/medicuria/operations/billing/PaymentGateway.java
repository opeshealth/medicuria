package org.medicuria.operations.billing;

/**
 * Port to an external payment provider (card, mobile money, ...). M19 ships NO provider: with no implementation bean the
 * service uses {@link UnconfiguredPaymentGateway} and every gateway tender fails closed ("gateway_not_configured") BEFORE
 * any payment row exists. A real adapter, its credentials and its sandbox acceptance are external to this module.
 *
 * Contract an adapter must honour (H03):
 *  - {@code charge} is called AFTER the INITIATED payment row is committed, outside any database transaction.
 *  - It must be idempotent on {@code businessKey}: the provider must never create a second charge for the same key.
 *  - A timeout or unreadable response is reported as TIMEOUT/ERROR (or thrown); M19 then records
 *    UNKNOWN_PENDING_LOOKUP, blocks any second charge for the amount, and resolves via {@code lookup}.
 *  - CONFIRMED must carry the provider-confirmed amount; a mismatch is never auto-confirmed.
 */
public interface PaymentGateway {
 enum Outcome{CONFIRMED,DECLINED,TIMEOUT,ERROR,NOT_FOUND}
 record ChargeRequest(String businessKey,String tenderCode,long amountMinor,String currency,String externalRef){}
 record Result(Outcome outcome,String gatewayRef,Long confirmedAmountMinor,String detailCode){}
 /**
  * How long after initiation a lookup NOT_FOUND is final, per the provider's documented consistency window. Null (the default)
  * means NOT_FOUND is never final: a lagging provider can still hold the charge, so the payment stays pending and the amount reserved.
  */
 default java.time.Duration notFoundFinalAfter(){return null;}
 boolean configured();
 Result charge(ChargeRequest request);
 Result lookup(String businessKey);
}
