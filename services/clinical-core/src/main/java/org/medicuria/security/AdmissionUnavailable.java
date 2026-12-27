package org.medicuria.security;

/**
 * It could not be decided who is asking or what they may do now: the rights database or the sign-in keys did not answer. Access stays closed, but the
 * session is not refused: the handler answers 503 and the reader tries again. An answer of 401 here would send a signed-in person back to the sign-in page.
 * It is not an IllegalStateException on purpose: several handlers read that as a conflict (409).
 */
public final class AdmissionUnavailable extends RuntimeException {
 private static final long serialVersionUID=1L;
 public AdmissionUnavailable(String what,Throwable cause){super(what,cause);}
}
