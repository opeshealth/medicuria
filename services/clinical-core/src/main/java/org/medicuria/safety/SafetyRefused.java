package org.medicuria.safety;

/** A stable, PHI-free refusal. The code is the only thing that crosses the HTTP boundary. */
public final class SafetyRefused extends RuntimeException {
 private final String code;
 public SafetyRefused(String code){super(code,null,false,false);this.code=code;}
 public String code(){return code;}
}
