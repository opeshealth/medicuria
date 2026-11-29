package org.synqoria.nutrition;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.synqoria.allergy.AllergyJdbc;
import org.synqoria.nutrition.domain.Domain.Actor;
import org.synqoria.safety.ModuleGate;
import org.synqoria.safety.SafetyPgFixture;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/** Execute with tools/verify_m07_m26_withdrawal.py against its fresh synthetic databases. */
public final class M07M26Withdrawal {
    private static final JsonMapper WIRE = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();

    private static void restricted(Connection db, String expectedRole, String table) throws Exception {
        try (var statement = db.prepareStatement("""
                SELECT current_setting('server_version_num')::int = 180006 AND current_user = ?
                  AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolinherit
                  AND c.relowner <> r.oid AND c.relrowsecurity AND c.relforcerowsecurity
                FROM pg_roles r, pg_class c WHERE r.rolname = current_user AND c.oid = to_regclass(?)
                """)) {
            statement.setString(1, expectedRole);
            statement.setString(2, table);
            try (var result = statement.executeQuery()) {
                assertTrue(result.next() && result.getBoolean(1), "Restricted PG18.6 with FORCE RLS required");
            }
        }
    }

    private static Actor scoped(Actor original, SafetyPgFixture fixture) {
        return new Actor(original.id(), fixture.cell, fixture.fac, original.grants());
    }

    private static String apply(NutritionPgIntegrationTest nutrition, UUID patient, Map<String, Object> projection) {
        assertEquals("READY", projection.get("feedStatus"), "Expected a transferable M07 projection");
        var wire = WIRE.convertValue(projection.get("feed"), OrderService.Allergies.class);
        nutrition.clock.now = Instant.now();
        var reply = nutrition.orders.feedAllergies(nutrition.integrator, UUID.randomUUID(), patient, wire);
        return (String) nutrition.body(nutrition.ok(reply)).get("status");
    }

    public static void main(String[] args) throws Exception {
        var source = new SafetyPgFixture();
        source.base();
        source.activateM07Config(true);
        var assessor = source.who(SafetyPgFixture.M07_CAPS);
        var gate = new ModuleGate("M07", Map.of("SYNQORIA_M07_ENABLED", "true",
                "SYNQORIA_M07_AUTHORIZATION_REF", SafetyPgFixture.AUTH)::get);
        var authority = new AllergyJdbc(source.scoped(assessor), gate);
        var patient = source.patient();

        NutritionPgIntegrationTest.env();
        var nutrition = new NutritionPgIntegrationTest();
        nutrition.setUp();
        nutrition.integrator = scoped(nutrition.integrator, source);
        nutrition.planner = scoped(nutrition.planner, source);
        nutrition.approver = scoped(nutrition.approver, source);
        nutrition.clinician = scoped(nutrition.clinician, source);
        try (var m07 = SafetyPgFixture.runtime(); var m26 = nutrition.runtimeDs.getConnection()) {
            restricted(m07, "synqoria_clinical_runtime", "public.allergy_list_state");
            restricted(m26, "synqoria_nutrition_runtime", "synqoria_nutrition.allergy_snapshots");
        }
        nutrition.clock.now = Instant.now();
        nutrition.patient(patient, "SYNTHETIC-WITHDRAWAL", "W1", "B01");
        var prior = authority.assess(assessor, UUID.randomUUID(), patient, "NO_KNOWN_ALLERGIES",
                null, "PATIENT", null, Instant.now());
        var earlier = authority.feed(assessor, patient, Instant.now());
        assertEquals("applied", apply(nutrition, patient, earlier));
        assertEquals("already_applied", apply(nutrition, patient, earlier));
        nutrition.approvedOrder(patient);
        var batch = nutrition.production.create(nutrition.planner, UUID.randomUUID(),
                new ProductionService.BatchRequest("W1", LocalDate.now(ZoneOffset.UTC), "LUNCH",
                        nutrition.clock.instant().plusSeconds(3600)));
        var meal = nutrition.mealOf(nutrition.body(nutrition.ok(batch)), patient);
        assertEquals("PLANNED", nutrition.status("meal_services", meal));
        var next = authority.assess(assessor, UUID.randomUUID(), patient, "UNKNOWN",
                "SYNTHETIC_REASSESSMENT", "CLINICIAN", null, Instant.now());
        assertEquals(prior.listVersion() + 1, next.listVersion());
        assertEquals("UNKNOWN", authority.summary(assessor, patient, Instant.now()).get("assessmentState"));
        var withdrawal = authority.feed(assessor, patient, Instant.now());
        if ("NOT_FEEDABLE".equals(withdrawal.get("feedStatus"))) {
            assertEquals("UNKNOWN", withdrawal.get("reason"));
            assertFalse(withdrawal.containsKey("feed"));
            boolean oldSnapshot = nutrition.db.scoped(nutrition.integrator, () -> nutrition.db.jdbc.queryForObject("""
                    SELECT source_version = ? AND no_known_allergies FROM synqoria_nutrition.allergy_snapshots
                    WHERE patient_ref = ?
                    """, Boolean.class, prior.listVersion(), patient));
            assertTrue(oldSnapshot);
            assertEquals("PLANNED", nutrition.status("meal_services", meal));
            System.out.println("GAP: M07 committed UNKNOWN v2 without a transferable event. "
                    + "M26 retains verified no-known v1 and the affected meal remains PLANNED.");
            System.exit(2);
        }
        assertEquals("applied", apply(nutrition, patient, withdrawal));
        assertEquals("already_applied", apply(nutrition, patient, withdrawal));
        assertEquals("already_applied", apply(nutrition, patient, earlier));
        assertEquals("HELD", nutrition.status("meal_services", meal));
        var observed = nutrition.db.scoped(nutrition.integrator, () -> nutrition.db.rows("""
                SELECT no_known_allergies, source_version FROM synqoria_nutrition.allergy_snapshots
                WHERE patient_ref=?
                """, patient).getFirst());
        assertEquals(Boolean.FALSE, observed.get("noKnownAllergies"));
        assertEquals(next.listVersion(), ((Number) observed.get("sourceVersion")).longValue());
        System.out.println("PASS: versioned withdrawal retained after replay and the affected meal was held.");
    }
}
