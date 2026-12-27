package org.medicuria.security;
import java.time.Instant;
import java.util.*;
/** P03-B0012: fail-closed revocation/policy fence evaluated from trusted storage on admission. False: ended. Not readable: AdmissionUnavailable, never false. */
@FunctionalInterface public interface SessionEpochFence {
 boolean current(TrustedSessionAdmission.VerifiedIdentity identity,Instant now);
 static SessionEpochFence unavailable(){return (id,now)->{throw new AdmissionUnavailable("session epoch",null);};}
}
