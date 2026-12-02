package org.medicuria.production;

/** Stable, secret-free refusal raised before any port is bound. The process exits 78 (EX_CONFIG). */
public final class ProductionStartupRefused extends RuntimeException {
 private final String code;
 public ProductionStartupRefused(String code){super(code);this.code=code;}
 public String code(){return code;}
}
