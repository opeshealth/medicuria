package org.medicuria.insurance;

/**
 * TEST STUB. The real class lives in services/insurance-core (M20 branch). Only the nested Problem exception, which the copied
 * BillingLedgerPort and the HTTP adapter throw, is reproduced here so that the adapter compiles and is exercised against M19.
 */
public final class InsuranceApplication {
 private InsuranceApplication(){}
 public static final class Problem extends RuntimeException{
  private final String code;
  public Problem(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
}
