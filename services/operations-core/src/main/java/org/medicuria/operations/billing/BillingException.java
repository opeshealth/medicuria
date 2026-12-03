package org.medicuria.operations.billing;

/** Redacted business error: a stable machine code and an HTTP status class. Never carries tenant, patient or SQL detail. */
public final class BillingException extends RuntimeException {
 private final int status;
 private BillingException(String code,int status){super(code);this.status=status;}
 public int status(){return status;}
 public static BillingException bad(String code){return new BillingException(code,400);}
 public static BillingException notFound(String code){return new BillingException(code,404);}
 public static BillingException conflict(String code){return new BillingException(code,409);}
 /** Fail-closed: required facility configuration (currency, tariff, tax, account, tender, gateway) does not exist. */
 public static BillingException notConfigured(String code){return new BillingException(code,422);}
 public static BillingException denied(String code){return new BillingException(code,403);}
}
