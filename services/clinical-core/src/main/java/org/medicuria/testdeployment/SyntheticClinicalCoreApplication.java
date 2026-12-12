package org.medicuria.testdeployment;

import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * TEST-ONLY: the synthetic-data test deployment on the Spring Boot runtime (stage 1 of docs/engineering/clinical-core-spring-boot-migration.md).
 * It is {@link SyntheticTestCompositionRoot} with a different web server underneath: the same assembly, refusals, banner, handlers and response marking.
 * Spring Boot hosts the assembled handlers through {@code org.medicuria.boot.LegacyHandlerServlet} and creates nothing else.
 *
 * <p>Like the rest of this package it is compiled only by the {@code synthetic-test-deployment} profile and is never part of a production artifact.
 * It reads no setting itself: the composition root reads the process environment, validates it and decides everything before Spring starts.
 */
@SpringBootApplication
public class SyntheticClinicalCoreApplication {
 /** Process entry point on the Spring Boot runtime. Exits 78 with a stable refusal code unless every gate passes; no port is opened before that. */
 public static void main(String[] args)throws Exception{SyntheticTestCompositionRoot.run("spring");}
}
