package org.medicuria.operations.billing;

import java.util.Map;

/** Redacted business error: a stable machine code and an HTTP status class. Never carries tenant, patient or SQL detail. */
public final class BillingException extends RuntimeException {
 private final int status;
 private final transient Map<String,Object> details;
 private BillingException(String code,int status){this(code,status,Map.of());}
 private BillingException(String code,int status,Map<String,Object> details){super(code);this.status=status;this.details=Map.copyOf(details);}
 public int status(){return status;}
 /** What the caller needs to put it right, for example the product codes without a price. Empty for most refusals; never a patient or tenant detail. */
 public Map<String,Object> details(){return details==null?Map.of():details;}
 public static BillingException bad(String code){return new BillingException(code,400);}
 public static BillingException notFound(String code){return new BillingException(code,404);}
 public static BillingException conflict(String code){return new BillingException(code,409);}
 /** Fail-closed: required facility configuration (currency, tariff, tax, account, tender, gateway) does not exist. */
 public static BillingException notConfigured(String code){return new BillingException(code,422);}
 public static BillingException notConfigured(String code,Map<String,Object> details){return new BillingException(code,422,details);}
 public static BillingException denied(String code){return new BillingException(code,403);}
}
