package org.medicuria.imaging;

/** Stable, content-free refusal of an M12 command (the code is the contract; never a patient detail). */
public final class ImagingRefusal extends RuntimeException {
 private final String code;
 public ImagingRefusal(String code){super(code);this.code=code;}
 public String code(){return code;}
}
