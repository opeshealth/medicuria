package org.medicuria.hospital;

/** The hospital mode refused to start. The code is stable and machine-readable; it never carries a secret. */
public final class HospitalDeploymentRefused extends IllegalStateException {
 private static final long serialVersionUID=1L;
 private final String code;
 public HospitalDeploymentRefused(String code){super("hospital deployment refused: "+code);this.code=code;}
 public String code(){return code;}
}
