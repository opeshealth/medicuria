package org.medicuria.testdeployment;

/** The synthetic-data test composition refused to start or to assemble. The code is a stable machine-readable reason; it never carries a secret. */
public final class SyntheticDeploymentRefused extends IllegalStateException {
 private final String code;
 public SyntheticDeploymentRefused(String code){super("synthetic test deployment refused: "+code);this.code=code;}
 public String code(){return code;}
}
