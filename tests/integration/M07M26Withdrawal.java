package org.medicuria.nutrition;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.medicuria.allergy.AllergyJdbc;
import org.medicuria.allergy.AllergyModel;
import org.medicuria.security.TrustedAccessContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.nutrition.domain.Domain.Actor;
import org.medicuria.safety.ModuleGate;
import org.medicuria.safety.SafetyPgFixture;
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

    /** The admin fixture observes only the persisted recipient projection; all service operations use restricted roles. */
    @SuppressWarnings("unchecked")
    private static Map<String,Object> committedProjection(TrustedAccessContext actor, UUID patient, long version,
                                                          Map<String,Object> expected) throws Exception {
        String json=SafetyPgFixture.str("""
            SELECT n.projection::text FROM public.m07_nutrition_feed_events n
            JOIN public.clinical_outbox o ON (o.tenant_id,o.facility_id,o.event_id)=(n.tenant_id,n.facility_id,n.outbox_event_id)
            WHERE n.tenant_id=? AND n.facility_id=? AND n.patient_id=? AND n.list_version=?
              AND o.aggregate_id=n.patient_id AND o.aggregate_revision=n.list_version
              AND o.event_type='allergy.list_changed' AND o.schema_version=1
            """,actor.tenantId(),actor.facilityId(),patient,version);
        assertNotNull(json,"Expected an immutable recipient projection matching the shared metadata");
        assertEquals(WIRE.readTree(WIRE.writeValueAsString(expected)),WIRE.readTree(json));
        return WIRE.readValue(json,Map.class);
    }

    private static AllergyModel.Entry entry(String code, String text) {
        return new AllergyModel.Entry("allergy", null, "high", "confirmed", "active",
                code == null ? null : SafetyPgFixture.SUBSTANCES, code, null, code == null ? null : "Synthetic " + code, text,
                List.of(new AllergyModel.Reaction(SafetyPgFixture.MANIFESTATIONS, "R1", "Synthetic reaction", "moderate")),
                null, "PATIENT", null, null);
    }

    private static Map<String, Object> snapshot(NutritionPgIntegrationTest nutrition, UUID patient) {
        return nutrition.db.scoped(nutrition.integrator, () -> nutrition.db.rows("""
                SELECT no_known_allergies, source_version, withdrawal_state, allergen_codes
                FROM medicuria_nutrition.allergy_snapshots WHERE patient_ref=?
                """, patient).getFirst());
    }

    /** An allergy that nutrition cannot interpret must still replace its earlier "no known allergies". */
    private static void unrepresentable(SafetyPgFixture source, AllergyJdbc authority, TrustedAccessContext assessor,
                                        NutritionPgIntegrationTest nutrition, String ward, String bed,
                                        AllergyModel.Entry recorded) throws Exception {
        var patient = source.patient();
        nutrition.clock.now = Instant.now();
        nutrition.patient(patient, "SYNTHETIC-" + ward, ward, bed);
        var none = authority.assess(assessor, UUID.randomUUID(), patient, "NO_KNOWN_ALLERGIES", null, "PATIENT", null, Instant.now());
        var noKnown = committedProjection(assessor, patient, none.listVersion(), authority.feed(assessor, patient, Instant.now()));
        assertEquals("applied", apply(nutrition, patient, noKnown));
        nutrition.approvedOrder(patient);
        var meal = nutrition.mealOf(nutrition.body(nutrition.ok(nutrition.production.create(nutrition.planner, UUID.randomUUID(),
                new ProductionService.BatchRequest(ward, LocalDate.now(ZoneOffset.UTC).plusDays(1), "LUNCH",
                        nutrition.clock.instant().plusSeconds(3600))))), patient);
        assertEquals("PLANNED", nutrition.status("meal_services", meal));

        var allergy = authority.record(assessor, UUID.randomUUID(), patient, recorded, Instant.now());
        var blocked = committedProjection(assessor, patient, allergy.listVersion(), authority.feed(assessor, patient, Instant.now()));
        if (!"READY".equals(blocked.get("feedStatus"))) {
            assertEquals(Boolean.TRUE, snapshot(nutrition, patient).get("noKnownAllergies"));
            assertEquals("PLANNED", nutrition.status("meal_services", meal));
            System.out.println("GAP: M07 recorded an allergy without a transferable event (" + blocked.get("reason")
                    + "). M26 retains verified no-known v1 and the affected meal remains PLANNED.");
            System.exit(2);
        }
        @SuppressWarnings("unchecked") var wire = (Map<String, Object>) blocked.get("feed");
        assertEquals(Set.of("sourceEventId", "sourceVersion", "allergenCodes", "verifiedAt", "state", "allergyWords"), wire.keySet());
        assertEquals("WITHDRAWN", wire.get("state"));
        // The kitchen reads the allergy it has no code for in the words of the record, and nothing else of the entry.
        assertEquals(List.of(recorded.substanceText() != null ? recorded.substanceText() : recorded.substanceDisplay()), wire.get("allergyWords"));
        assertEquals("applied", apply(nutrition, patient, blocked));
        assertEquals("already_applied", apply(nutrition, patient, blocked));
        assertEquals("already_applied", apply(nutrition, patient, noKnown));
        assertEquals("HELD", nutrition.status("meal_services", meal));
        var held = snapshot(nutrition, patient);
        assertEquals(Boolean.FALSE, held.get("noKnownAllergies"));
        assertEquals("WITHDRAWN", held.get("withdrawalState"));
        assertEquals(allergy.listVersion(), ((Number) held.get("sourceVersion")).longValue());
        var proposal = nutrition.body(nutrition.ok(nutrition.orders.prescribe(nutrition.clinician, UUID.randomUUID(),
                nutrition.req(patient, "CARDIAC", "NORMAL", List.of(), List.of("LUNCH")))));
        assertEquals("allergy_words_confirmation_required", nutrition.code(() -> nutrition.orders.approve(nutrition.approver, UUID.randomUUID(),
                NutritionPgIntegrationTest.id(proposal), new OrderService.TransitionRequest(NutritionPgIntegrationTest.ver(proposal), "checked"))));

        // Coding the entry with a governed substance gives the next list version and restores a verified list.
        var coded = entry("S1", null);
        var corrected = authority.correct(assessor, UUID.randomUUID(), allergy.allergyId(), allergy.version(),
                new AllergyModel.Entry(coded.type(), coded.category(), coded.criticality(), coded.verificationStatus(), coded.clinicalStatus(),
                        coded.substanceSystem(), coded.substanceCode(), null, coded.substanceDisplay(), null, coded.reactions(), null,
                        "CLINICIAN", null, "SYNTHETIC_CODED"), Instant.now());
        var listed = committedProjection(assessor, patient, corrected.listVersion(), authority.feed(assessor, patient, Instant.now()));
        assertEquals("applied", apply(nutrition, patient, listed));
        assertEquals("already_applied", apply(nutrition, patient, blocked));
        var recovered = snapshot(nutrition, patient);
        assertNull(recovered.get("withdrawalState"));
        assertEquals(List.of("SYNTH_ONE"), recovered.get("allergenCodes"));
        assertEquals("HELD", nutrition.status("meal_services", meal));
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 2) throw new IllegalArgumentException("Use the private runner.");
        if ("resume".equals(args[0])) {
            resume(Path.of(args[1]));
            return;
        }
        var source = new SafetyPgFixture();
        source.base();
        source.activateM07Config(true);
        var assessor = source.who(SafetyPgFixture.M07_CAPS);
        var gate = new ModuleGate("M07", Map.of("MEDICURIA_M07_ENABLED", "true",
                "MEDICURIA_M07_AUTHORIZATION_REF", SafetyPgFixture.AUTH)::get);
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
            restricted(m07, "medicuria_clinical_runtime", "public.allergy_list_state");
            restricted(m26, "medicuria_nutrition_runtime", "medicuria_nutrition.allergy_snapshots");
        }
        nutrition.clock.now = Instant.now();
        nutrition.patient(patient, "SYNTHETIC-WITHDRAWAL", "W1", "B01");
        var prior = authority.assess(assessor, UUID.randomUUID(), patient, "NO_KNOWN_ALLERGIES",
                null, "PATIENT", null, Instant.now());
        var earlier = committedProjection(assessor, patient, prior.listVersion(), authority.feed(assessor, patient, Instant.now()));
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
        var withdrawal = committedProjection(assessor, patient, next.listVersion(), authority.feed(assessor, patient, Instant.now()));
        if ("NOT_FEEDABLE".equals(withdrawal.get("feedStatus"))) {
            assertEquals("UNKNOWN", withdrawal.get("reason"));
            assertFalse(withdrawal.containsKey("feed"));
            boolean oldSnapshot = nutrition.db.scoped(nutrition.integrator, () -> nutrition.db.jdbc.queryForObject("""
                    SELECT source_version = ? AND no_known_allergies FROM medicuria_nutrition.allergy_snapshots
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
                SELECT no_known_allergies, source_version FROM medicuria_nutrition.allergy_snapshots
                WHERE patient_ref=?
                """, patient).getFirst());
        assertEquals(Boolean.FALSE, observed.get("noKnownAllergies"));
        assertEquals(next.listVersion(), ((Number) observed.get("sourceVersion")).longValue());
        unrepresentable(source, authority, assessor, nutrition, "W2", "B02", entry(null, "Synthetic free text substance"));
        unrepresentable(source, authority, assessor, nutrition, "W3", "B03", entry("S9", null));
        Files.writeString(Path.of(args[1]), WIRE.writeValueAsString(Map.of(
                "tenant", source.tenant, "facility", source.fac, "cell", source.cell,
                "patient", patient, "meal", meal, "earlier", earlier.get("feed"), "withdrawal", withdrawal.get("feed"))));
        System.out.println("PASS: explicit withdrawal applied once, version retained, affected meal held.");
    }

    @SuppressWarnings("unchecked")
    private static void resume(Path checkpoint) throws Exception {
        var saved = WIRE.readValue(Files.readString(checkpoint), Map.class);
        UUID tenant = UUID.fromString((String)saved.get("tenant"));
        UUID facility = UUID.fromString((String)saved.get("facility"));
        UUID cell = UUID.fromString((String)saved.get("cell"));
        UUID patient = UUID.fromString((String)saved.get("patient"));
        UUID meal = UUID.fromString((String)saved.get("meal"));
        var earlier = WIRE.convertValue(saved.get("earlier"), OrderService.Allergies.class);
        var withdrawal = WIRE.convertValue(saved.get("withdrawal"), OrderService.Allergies.class);
        var runtime = new DriverManagerDataSource(System.getenv("MEDICURIA_NUTRITION_TEST_JDBC_URL"),
                "medicuria_nutrition_runtime", System.getenv("MEDICURIA_NUTRITION_TEST_DB_PASSWORD"));
        var clock = java.time.Clock.systemUTC();
        var db = new Db(new JdbcTemplate(runtime), WIRE, new DataSourceTransactionManager(runtime), clock,
                "medicuria_nutrition_runtime", 24, 120, "UTC");
        var orders = new OrderService(db);
        var integration = new Actor(UUID.randomUUID(), cell, facility, Set.of("m26:clinical_feed"));
        for (var event : List.of(earlier, withdrawal)) {
            var replay = orders.feedAllergies(integration, UUID.randomUUID(), patient, event);
            assertEquals("already_applied", ((Map<?,?>)replay.body()).get("status"));
        }
        var delayed = new OrderService.Allergies(UUID.randomUUID(), earlier.sourceVersion(),
                earlier.allergenCodes(), earlier.verifiedAt());
        assertEquals("stale_source_version", assertThrows(org.medicuria.nutrition.domain.Domain.Violation.class,
                () -> orders.feedAllergies(integration, UUID.randomUUID(), patient, delayed)).code());
        for (var wrong : List.of(new Actor(integration.id(), cell, UUID.randomUUID(), integration.grants()),
                new Actor(integration.id(), UUID.randomUUID(), facility, integration.grants()))) {
            assertEquals("patient_unknown", assertThrows(org.medicuria.nutrition.domain.Domain.Violation.class,
                    () -> orders.feedAllergies(wrong, UUID.randomUUID(), patient, withdrawal)).code());
        }
        var current = db.scoped(integration, () -> db.one("SELECT withdrawal_state,source_version FROM " +
                "medicuria_nutrition.allergy_snapshots WHERE patient_ref=?", patient));
        assertEquals("UNKNOWN", current.get("withdrawalState"));
        assertEquals(withdrawal.sourceVersion(), ((Number)current.get("sourceVersion")).longValue());

        var source = new SafetyPgFixture();
        var assessor = new TrustedAccessContext(tenant, facility, UUID.randomUUID(), SafetyPgFixture.M07_CAPS, Set.of(patient));
        var gate = new ModuleGate("M07", Map.of("MEDICURIA_M07_ENABLED", "true",
                "MEDICURIA_M07_AUTHORIZATION_REF", SafetyPgFixture.AUTH)::get);
        var authority = new AllergyJdbc(source.scoped(assessor), gate);
        var syntheticEntry = new AllergyModel.Entry("allergy", null, "high", "confirmed", "active",
                SafetyPgFixture.SUBSTANCES, "S1", null, "Synthetic S1", null,
                List.of(new AllergyModel.Reaction(SafetyPgFixture.MANIFESTATIONS,"R1","Synthetic reaction","moderate")),
                null, "PATIENT", null, null);
        var newest = authority.record(assessor, UUID.randomUUID(), patient, syntheticEntry, Instant.now());
        var persisted = committedProjection(assessor,patient,newest.listVersion(),authority.feed(assessor, patient, Instant.now()));
        var recovered = WIRE.convertValue(persisted.get("feed"), OrderService.Allergies.class);
        assertEquals(withdrawal.sourceVersion()+1, recovered.sourceVersion());
        assertEquals(List.of("SYNTH_ONE"), recovered.allergenCodes());
        assertEquals(200, orders.feedAllergies(integration, UUID.randomUUID(), patient, recovered).status());
        assertEquals("HELD", db.scoped(integration, () -> db.one("SELECT status FROM medicuria_nutrition.meal_services WHERE id=?",meal).get("status")));
        var after = db.scoped(integration, () -> db.one("SELECT withdrawal_state,source_version,allergen_codes FROM " +
                "medicuria_nutrition.allergy_snapshots WHERE patient_ref=?",patient));
        assertNull(after.get("withdrawalState"));
        assertEquals(recovered.sourceVersion(), ((Number)after.get("sourceVersion")).longValue());
        assertEquals(recovered.allergenCodes(), after.get("allergenCodes"));
        System.out.println("PASS: independent JVM refused stale and wrong-scope events, received a newer governed assessment and kept the meal held.");
    }
}
