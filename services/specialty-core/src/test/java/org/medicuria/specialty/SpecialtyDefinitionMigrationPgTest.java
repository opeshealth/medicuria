package org.medicuria.specialty;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Assumptions;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.SpecialtyApplication.*;
import static org.medicuria.specialty.SpecialtyStore.*;

/** Opt-in upgrade proof. Run alone on a dedicated empty synthetic PostgreSQL cluster/database.
 * Never drops schemas, alters credentials, or connects to a production database intentionally.
 */
class SpecialtyDefinitionMigrationPgTest {
    private static final String ROLE = "medicuria_specialty_runtime";
    private static final List<String> TABLES = List.of("episodes", "assessments", "transition_events",
        "commands", "audit_events", "outbox", "package_activations", "pathways", "closure_reasons",
        "followups", "order_links", "correlation_issuers", "record_correlations");
    private static final Set<String> VERSIONED = Set.of("episodes", "package_activations", "pathways");
    private static UUID key() { return UUID.randomUUID(); }
    @SuppressWarnings("unchecked")
    private static UUID id(Reply reply) { return UUID.fromString((String)((Map<String,Object>)reply.body()).get("id")); }
    private static String env(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing test setting: "+name);
        return value;
    }
    private static void apply(DriverManagerDataSource admin, Path file) throws Exception {
        try (Connection c=admin.getConnection(); Statement s=c.createStatement()) {
            s.execute(Files.readString(file));
        }
    }
    private static Map<String,String> snapshot(JdbcTemplate db, boolean migrated) {
        Map<String,String> result = new LinkedHashMap<>();
        for (String table : TABLES) {
            String row = "to_jsonb(t)"+(migrated && VERSIONED.contains(table)?" - 'definition_revision'":"");
            result.put(table, db.queryForObject("SELECT coalesce(jsonb_agg(x ORDER BY x::text),'[]'::jsonb)::text FROM (SELECT "+row+" AS x FROM medicuria_specialty."+table+" t) q", String.class));
        }
        return result;
    }
    @Test void populatedUpgradePreservesLegacyRecordsAndRejectsUninstalledDefinitions() throws Exception {
        Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M17_E1B_UPGRADE_TEST")),"explicit scratch upgrade opt-in required");
        String url=env("MEDICURIA_M17_TEST_JDBC_URL");
        var adminDs=new DriverManagerDataSource(url,env("MEDICURIA_M17_TEST_ADMIN_USER"),env("MEDICURIA_M17_TEST_ADMIN_PASSWORD"));
        var admin=new JdbcTemplate(adminDs);
        // A second guard beyond the explicit environment opt-in. Refuse any nonempty M17 schema.
        assertTrue(admin.queryForObject("SELECT current_database()",String.class).matches("medicuria_m17_e1b_[a-z0-9_]+"),"dedicated scratch database name required");
        assertEquals(Boolean.TRUE,admin.queryForObject("SELECT rolsuper FROM pg_roles WHERE rolname=current_user",Boolean.class),"test-only admin must be able to compare all FORCE RLS data");
        assertEquals(Boolean.TRUE,admin.queryForObject("SELECT to_regnamespace('medicuria_specialty') IS NULL AND to_regnamespace('medicuria_specialty_fence') IS NULL",Boolean.class),"scratch DB must be empty; no schema deletion performed");
        // Restricted runtime login must have been provisioned by the scratch-cluster owner.
        assertEquals(Boolean.TRUE,admin.queryForObject("SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=? AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)",Boolean.class,ROLE));
        Path migrations=Path.of("db","migration");
        for(String name:List.of("V100__m17_specialty_episode_core.sql","V101__m17_specialty_configuration_followups_links.sql","V102__m17_owner_attested_links.sql","V103__m39_cell_write_fence.sql")) apply(adminDs,migrations.resolve(name));
        var rt=new DriverManagerDataSource(url,ROLE,env("MEDICURIA_M17_TEST_RUNTIME_PASSWORD"));
        var jdbc=new JdbcTemplate(rt);
        var store=new SpecialtyStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(rt),(actor,patient)->true,ROLE);
        UUID cell=key(),facility=key(),patient=key(),maker=key(),checker=key(),clin=key();
        var mk=new Actor(maker,cell,facility,Set.of("m17:configure"));
        var ck=new Actor(checker,cell,facility,Set.of("m17:approve_config"));
        var care=new Actor(clin,cell,facility,Set.of("m17:enrol","m17:assess","m17:advance","m17:followup","m17:read","m17:close"));
        UUID sampleEpisode=null,samplePath=null;
        // The rows before the upgrade are written with today's store, which also notes each session for billing in a table that only V110 brings
        // and looks for planned sessions in a table that only V111 brings. A stand-in takes those notes here and goes before the picture of the old rows is taken, so the old schema and its rows stay as they were.
        admin.execute("CREATE TABLE medicuria_specialty.session_handoffs(event_id uuid,cell_id uuid,facility_id uuid,assessment_id uuid)");
        admin.execute("GRANT INSERT ON medicuria_specialty.session_handoffs TO "+ROLE);
        admin.execute("CREATE TABLE medicuria_specialty.planned_sessions(id uuid,cell_id uuid,facility_id uuid,episode_id uuid,state text)");
        admin.execute("GRANT SELECT,UPDATE ON medicuria_specialty.planned_sessions TO "+ROLE);
        // Today's store also asks which specialties are kept apart, in a table that only V113 brings: an empty stand-in means the list of the installation.
        admin.execute("CREATE TABLE medicuria_specialty.confidential_specialties(cell_id uuid,facility_id uuid,version bigint,status text,codes text)");
        admin.execute("GRANT SELECT ON medicuria_specialty.confidential_specialties TO "+ROLE);
        for(String pkg:new TreeSet<>(InstalledSpecialtyCodes.VALUES)) {
            UUID activation=id(store.proposeActivation(mk,key(),new ActivationRequest(pkg,"SYNTHETIC-PROTOCOL-REF")));
            store.actOnActivation(ck,key(),activation,"approve",new Action(1));
            UUID path=id(store.proposePathway(mk,key(),new PathwayRequest(pkg,"SYNTH_PATH",1,"Synthetic pathway","Parcours synthétique","SYNTHETIC-PROTOCOL-REF")));
            store.actOnPathway(ck,key(),path,"approve",new Action(1));
            UUID ep=id(store.enrol(care,key(),new EnrolRequest(patient,pkg,path,null,clin,"Synthetic",LocalDate.of(2026,1,1))));
            store.assess(care,key(),ep,new AssessRequest("SPECIALTY_ASSESSMENT",Map.of("text","Synthetic legacy record"),null));
            store.startTreatment(care,key(),ep,new Action(2));
            store.scheduleFollowup(care,key(),ep,new FollowupRequest(LocalDate.of(2026,1,2),"SYNTH_REVIEW"));
            if(pkg.equals("CARDIOLOGY")){sampleEpisode=ep;samplePath=path;}
        }
        assertNotNull(sampleEpisode); assertNotNull(samplePath);
        assertEquals(8,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Integer.class));
        assertEquals(8,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.session_handoffs",Integer.class));
        admin.execute("DROP TABLE medicuria_specialty.session_handoffs");
        admin.execute("DROP TABLE medicuria_specialty.planned_sessions");
        admin.execute("DROP TABLE medicuria_specialty.confidential_specialties");
        Map<String,String> before=snapshot(admin,false);
        apply(adminDs,migrations.resolve("V104__m17_legacy_definition_revision.sql"));
        apply(adminDs,migrations.resolve("V105__m17_compiled_install_ledger.sql"));
        apply(adminDs,migrations.resolve("V106__m17_typed_record_boundary.sql"));
        for(String t:List.of("compiled_definition_installations","typed_episode_bindings","typed_clinical_records"))
            assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_specialty."+t,Integer.class),"upgrade must not install or bind a clinical package");
        assertEquals(17,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_specialty' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
        assertEquals(before,snapshot(admin,true),"all original persisted row values, including historical digests and event IDs, must survive");
        assertEquals(8,jdbc.queryForObject("SELECT count(*) FROM medicuria_specialty.package_definitions",Integer.class));
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM medicuria_specialty.package_definitions WHERE manifest_sha256<>encode(sha256(convert_to(manifest_utf8,'UTF8')),'hex')",Integer.class));
        for(String t:VERSIONED) assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_specialty."+t+" WHERE definition_revision<>1",Integer.class));
        assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_specialty_fence.m39_unfenced_tables()",Integer.class));
        assertEquals(Boolean.TRUE,admin.queryForObject("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='medicuria_specialty.package_definitions'::regclass",Boolean.class));
        for(String p:List.of("INSERT","UPDATE","DELETE","TRUNCATE")) assertEquals(Boolean.FALSE,admin.queryForObject("SELECT has_table_privilege(?, 'medicuria_specialty.package_definitions', ?)",Boolean.class,ROLE,p));
        assertThrows(DataAccessException.class,()->jdbc.update("UPDATE medicuria_specialty.package_definitions SET manifest_utf8='{}' WHERE package_code='CARDIOLOGY'"));
        assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.package_definitions SET manifest_sha256=manifest_sha256 WHERE package_code='CARDIOLOGY'"));
        UUID path=samplePath,ep=sampleEpisode;
        assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_specialty.episodes(id,cell_id,facility_id,patient_ref,package_code,pathway_id,responsible_clinician,episode_start,enrolled_by) VALUES(?,?,?,?,'DENTISTRY',?,?,current_date,?)",key(),cell,facility,patient,path,clin,maker));
        assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_specialty.episodes(id,cell_id,facility_id,patient_ref,package_code,pathway_id,responsible_clinician,episode_start,enrolled_by,definition_revision) VALUES(?,?,?,?,'CARDIOLOGY',?,?,current_date,?,2)",key(),cell,facility,patient,path,clin,maker));
        assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_specialty.pathways(id,cell_id,facility_id,package_code,pathway_code,pathway_version,label_en,label_fr,protocol_ref,proposed_by) VALUES(?,?,?,'OPHTHALMOLOGY','RESERVED',1,'Draft','Brouillon','SYNTHETIC',?)",key(),cell,facility,maker));
        assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.assessments SET content='{}'::jsonb WHERE episode_id=?",ep));
        assertEquals(before,snapshot(admin,true),"negative tests must have no effect");
        // From here today's store works on the upgraded rows, so it needs the real table it reads before it opens a record.
        apply(adminDs,migrations.resolve("V113__m17_confidential_specialties_are_a_setting.sql"));
        assertEquals("TREATMENT_FOLLOWUP",store.detail(care,ep).get("status"));
        assertEquals("not_found",assertThrows(Problem.class,()->store.detail(new Actor(clin,cell,key(),Set.of("m17:read")),ep)).code);
        UUID retry=key();
        var request=new EnrolRequest(patient,"CARDIOLOGY",path,null,clin,"Post-migration synthetic",LocalDate.of(2026,1,3));
        assertEquals(id(store.enrol(care,retry,request)),id(store.enrol(care,retry,request)),"replay must preserve committed identity");
        assertEquals(9,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Integer.class));
        // Keep this dedicated database for inspection. Scratch-cluster owner cleans up separately.
    }
}
