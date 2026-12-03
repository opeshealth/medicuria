package org.medicuria.operations.billing;

/** Fail-closed default: there is no payment provider, so nothing can be charged through a gateway. */
final class UnconfiguredPaymentGateway implements PaymentGateway {
 @Override public boolean configured(){return false;}
 @Override public Result charge(ChargeRequest request){throw BillingException.notConfigured("gateway_not_configured");}
 @Override public Result lookup(String businessKey){throw BillingException.notConfigured("gateway_not_configured");}
}
