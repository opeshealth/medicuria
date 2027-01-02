package org.medicuria.testdeployment;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.security.TrustedSessionAdmission;
import org.medicuria.triage.TriageJdbcPersistence;

/**
 * What the one assembly of clinical-core ({@link SyntheticTestCompositionRoot#assemble}) must know about the installation it runs in. There are two:
 * {@link SyntheticDeploymentConfig}, the test mode, and {@code org.medicuria.hospital.HospitalDeploymentConfig}, the hospital mode. The modules are wired
 * once, for both; only the answers below differ. An object of either class exists only after its own start-up checks passed.
 */
public interface InstallationProfile {
 /** One resolver for the chart and for triage. */
 interface Keys extends LongitudinalEnvelopeCrypto.KeyResolver,TriageJdbcPersistence.KeyResolver {}

 String issuer();
 String audience();
 String jdbcUrl();
 String dbUser();
 String dbPassword();
 String bindHost();
 int port();
 /** Checks the trusted issuer once more, just before the modules are built. */
 void requireIssuer();
 /** Throws its refusal when the connected database (name in lower case) is not one this mode may open. */
 void requireDatabase(String name);
 Keys keys();
 /** The bytes behind fingerprints and search tokens. They never change, also when a new data key is brought in. */
 byte[] fingerprintKey();
 TrustedSessionAdmission.IdentityVerifier identityVerifier(Clock clock,Instant keyValidUntil);
 /** True when a sign-in that says it was one factor (staff ID with a password or PIN) is let in. */
 boolean singleFactorAdmitted();
 /** The identities of the operator's file, checked by the rules of this mode. */
 SyntheticRoster roster();
 /** True when the file may not name a person: rights of staff come from the identity database, which must then be configured. */
 boolean staffFromIdentityOnly();
 /** Lines for the log at start. */
 List<String> banner();
 /** Headers on every answer. */
 Map<String,String> marking();
 /** True when the routes that exist for test data only are served. */
 boolean testSupportRoutes();
 /** Endpoints of this mode alone, served by Spring MVC, and the raw paths they own. */
 default List<Object> ownControllers(){return List.of();}
 default boolean ownsPath(String rawPath){return false;}
}
