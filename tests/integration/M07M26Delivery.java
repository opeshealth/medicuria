package org.medicuria.nutrition;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.safety.SafetyPgFixture.*;

import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.KeyStore;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.atomic.*;
import javax.net.ssl.*;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.medicuria.allergy.AllergyJdbc;
import org.medicuria.allergy.AllergyModel;
import org.medicuria.events.nutrition.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** Real signed Spring HTTP admission, temporary TLS consent peer and restricted source and recipient databases. */
public final class M07M26Delivery {
    private static void respond(HttpExchange exchange,int status,String json) throws java.io.IOException {
        byte[] bytes=json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type","application/json");
        exchange.sendResponseHeaders(status,bytes.length);
        try(var stream=exchange.getResponseBody()){stream.write(bytes);}
    }
    private static HttpsServer consent(Path keys,String password,AtomicBoolean allow,AtomicInteger decisions) throws Exception {
        KeyStore store=KeyStore.getInstance("PKCS12");
        try(var in=Files.newInputStream(keys)){store.load(in,password.toCharArray());}
        var km=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        km.init(store,password.toCharArray());
        var tls=SSLContext.getInstance("TLS");
        tls.init(km.getKeyManagers(),null,null);
        var server=HttpsServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.setHttpsConfigurator(new HttpsConfigurator(tls));
        server.createContext("/token",e->respond(e,200,"{\"access_token\":\"fixture-only-m32-credential\",\"expires_in\":180}"));
        server.createContext("/api/v1/privacy/authorization/evaluate",e->{
            decisions.incrementAndGet();
            boolean scoped="Bearer fixture-only-m32-credential".equals(e.getRequestHeaders().getFirst("Authorization"))
                && e.getRequestURI().getQuery().contains("recipient=nutrition-test") && allow.get();
            respond(e,200,"{\"allowed\":"+scoped+"}");
        });
        server.start();
        return server;
    }
    private static UUID id(Map<String,Object> state,String name){return UUID.fromString((String)state.get(name));}

    public static void main(String[] args) throws Exception {
        Path temp=Path.of(args[0]).getParent(),keys=temp.resolve("relay.p12");
        String password=System.getenv("MEDICURIA_FIXTURE_KEY_PASSWORD");
        System.setProperty("javax.net.ssl.trustStore",temp.resolve("trust.p12").toString());
        System.setProperty("javax.net.ssl.trustStorePassword",password);
        var allow=new AtomicBoolean(false);
        var decisions=new AtomicInteger();
        var peer=consent(keys,password,allow,decisions);
        String privacy="https://localhost:"+peer.getAddress().getPort();
        System.setProperty("medicuria.fixture.issuer",privacy);
        try(var web=new SpringApplicationBuilder(Api.class,Platform.Errors.class,Db.class,FacilitySettings.class,SettingHistory.class,Safety.class,
                OrderService.class,ProductionService.class,DeliveryService.class,WorklistService.class,PrintService.class,
                NutritionJwtHttpIntegrationTest.Cfg.class).run("--server.address=127.0.0.1","--server.port=0",
                    "--server.ssl.enabled=true","--server.ssl.key-store="+keys.toUri(),"--server.ssl.key-store-password="+password,
                    "--server.ssl.key-store-type=PKCS12","--medicuria.nutrition.db-runtime-role=medicuria_nutrition_runtime",
                    "--medicuria.nutrition.allergy-max-age-hours=24","--medicuria.nutrition.meal-window-minutes=120")){
            int port=((WebServerApplicationContext)web).getWebServer().getPort();
            var state=SafetyJson.parseObject(Files.readString(Path.of(args[0])));
            UUID patient=id(state,"patient"),cell=id(state,"cell"),tenant=id(state,"tenant"),facility=id(state,"facility");
            var scope=new AllergyDelivery.Scope(cell,tenant,facility,NutritionJwtHttpIntegrationTest.USER,"https://localhost:"+port,
                NutritionJwtHttpIntegrationTest.AUDIENCE,privacy,privacy,"nutrition-test");
            Path policy=temp.resolve("policy"),secret=temp.resolve("consent.secret"),writer=temp.resolve("writer.jwt");
            Files.writeString(policy,"allergy:feed|TREATMENT|nutrition-test|DISCLOSE");
            Files.writeString(secret,"ephemeral-fixture-only");
            Map<String,String> env=Map.of("MEDICURIA_M32_BASE_URL",privacy,"MEDICURIA_M32_TOKEN_ENDPOINT",privacy+"/token",
                "MEDICURIA_M32_POLICY_FILE",policy.toString(),"MEDICURIA_M32_CLIENT_SECRET_FILE",secret.toString(),
                "MEDICURIA_M32_CLIENT_ID","nutrition-fixture","MEDICURIA_M32_AUDIENCE","privacy");
            var jwt=new NutritionJwtHttpIntegrationTest();
            String token=jwt.token(NutritionJwtHttpIntegrationTest.KEYS,privacy,scope.audience(),List.of("m26:clinical_feed"),
                500,500,Map.of(),cell,facility);
            String login="fixture_nutrition_relay", pwd=UUID.randomUUID().toString();
            try(var db=admin();var sql=db.createStatement()){
                sql.execute("CREATE ROLE medicuria_nutrition_delivery NOLOGIN NOINHERIT");
                sql.execute("CREATE ROLE "+login+" LOGIN NOINHERIT PASSWORD '"+pwd+"'");
                sql.execute("GRANT medicuria_nutrition_delivery TO "+login+" WITH INHERIT FALSE, SET TRUE");
                sql.execute(Files.readString(Path.of("../../deploy/production/commissioning/m07_nutrition_delivery.sql")));
                exec(db,"INSERT INTO m07_nutrition_delivery.bindings VALUES(?,?,?,?,?,?,?,?,?,?,clock_timestamp(),clock_timestamp()+interval '20 minutes')",
                    login,cell,tenant,facility,scope.writer(),scope.origin(),scope.audience(),privacy,privacy,scope.recipient());
            }
            var actor=new TrustedAccessContext(tenant,facility,UUID.randomUUID(),M07_CAPS,Set.of(patient));
            var gate=new ModuleGate("M07",Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",AUTH)::get);
            var source=new AllergyJdbc(new SafetyPgFixture().scoped(actor),gate);
            // The restart phase left one mapped entry. Entering it in error closes the last entry, so the assessment becomes UNKNOWN.
            UUID recorded=UUID.fromString(str("SELECT allergy_id::text FROM allergy_intolerance_versions WHERE patient_id=?",patient));
            var closed=new AllergyModel.Entry("allergy",null,"high","entered-in-error",null,SUBSTANCES,"S1",null,"Synthetic S1",null,
                List.of(new AllergyModel.Reaction(MANIFESTATIONS,"R1","Synthetic reaction","moderate")),null,"CLINICIAN",null,"SYNTHETIC_ENTERED_IN_ERROR");
            long version=source.correct(actor,UUID.randomUUID(),recorded,1,closed,Instant.now()).listVersion();
            AllergyDelivery.Connections connections=()->DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_JDBC_URL"),login,pwd);
            var recipient=NutritionDeliveryHttp.fromConfig(scope,writer,env);
            var relay=new AllergyDelivery(scope,connections,recipient);
            assertFalse(relay.caughtUp());
            assertEquals(1,relay.capture());
            assertEquals(0,relay.capture());
            assertTrue(relay.deliverOne());
            assertEquals("CONSENT_UNAVAILABLE",str("SELECT last_error FROM m07_nutrition_delivery.receipts"));
            assertEquals(1,decisions.get());
            allow.set(true);
            Files.writeString(writer,jwt.token(NutritionJwtHttpIntegrationTest.OTHER,privacy,scope.audience(),
                List.of("m26:clinical_feed"),500,500,Map.of(),cell,facility));
            due();
            assertTrue(relay.deliverOne());
            assertEquals("TARGET_REJECTED",str("SELECT last_error FROM m07_nutrition_delivery.receipts"));
            Files.writeString(writer,token);
            due();
            // Simulate a recipient commit followed by a connection loss before the source receipt.
            var interrupted=new AllergyDelivery(scope,connections,new AllergyDelivery.Recipient(){
                public boolean permitted(UUID p,Instant t){return recipient.permitted(p,t);}
                public void send(UUID p,UUID k,long v,Map<String,Object> body) throws AllergyDelivery.Failure{
                    recipient.send(p,k,v,body);
                    throw new AllergyDelivery.Failure(AllergyDelivery.Reason.TARGET_UNAVAILABLE);
                }
            });
            assertTrue(interrupted.deliverOne());
            assertFalse(relay.caughtUp());
            due();
            var restarted=new AllergyDelivery(scope,connections,NutritionDeliveryHttp.fromConfig(scope,writer,env));
            assertTrue(restarted.deliverOne());
            assertTrue(restarted.caughtUp());
            assertEquals("DELIVERED",str("SELECT disposition FROM m07_nutrition_delivery.receipts"));
            assertEquals(4,count("SELECT attempts FROM m07_nutrition_delivery.receipts"));
            try(var db=DriverManager.getConnection(System.getenv("MEDICURIA_NUTRITION_TEST_JDBC_URL"),
                    System.getenv("MEDICURIA_NUTRITION_TEST_ADMIN_USER"),System.getenv("MEDICURIA_NUTRITION_TEST_ADMIN_PASSWORD"));
                    var stmt=db.prepareStatement("SELECT withdrawal_state,source_version,(SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_id=s.patient_ref AND action='FEED_APPLIED' AND aggregate_type='ALLERGY_SNAPSHOT' AND aggregate_version=?) FROM medicuria_nutrition.allergy_snapshots s WHERE patient_ref=?")){
                stmt.setLong(1,version);stmt.setObject(2,patient);
                try(var r=stmt.executeQuery()){assertTrue(r.next());assertEquals("UNKNOWN",r.getString(1));assertEquals(version,r.getLong(2));assertEquals(1,r.getLong(3));}
            }
            // After an outage, an older "no known allergies" must never reach nutrition ahead of a later free-text allergy.
            source.assess(actor,UUID.randomUUID(),patient,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,Instant.now());
            assertEquals(1,restarted.capture());
            var uncoded=new AllergyModel.Entry("allergy",null,"high","confirmed","active",null,null,null,null,"Synthetic free text",
                List.of(new AllergyModel.Reaction(MANIFESTATIONS,"R1","Synthetic reaction","moderate")),null,"PATIENT",null,null);
            long latest=source.record(actor,UUID.randomUUID(),patient,uncoded,Instant.now()).listVersion();
            assertFalse(restarted.deliverOne(),"the later version is committed but not captured yet");
            assertEquals(1,restarted.capture());
            try(var db=admin()){exec(db,"UPDATE m07_nutrition_delivery.receipts SET next_attempt_at=clock_timestamp()+interval '1 hour' WHERE list_version=?",latest);}
            assertFalse(restarted.deliverOne(),"the later version is waiting for its retry");
            due();
            assertTrue(restarted.deliverOne());
            assertEquals("DELIVERED",str("SELECT disposition FROM m07_nutrition_delivery.receipts WHERE list_version=?",latest));
            assertFalse(restarted.caughtUp());
            assertTrue(restarted.deliverOne());
            assertEquals("SUPERSEDED",str("SELECT disposition FROM m07_nutrition_delivery.receipts WHERE list_version=?",latest-1));
            assertTrue(restarted.caughtUp());
            try(var db=DriverManager.getConnection(System.getenv("MEDICURIA_NUTRITION_TEST_JDBC_URL"),
                    System.getenv("MEDICURIA_NUTRITION_TEST_ADMIN_USER"),System.getenv("MEDICURIA_NUTRITION_TEST_ADMIN_PASSWORD"));
                    var stmt=db.prepareStatement("SELECT withdrawal_state,no_known_allergies,source_version FROM medicuria_nutrition.allergy_snapshots WHERE patient_ref=?")){
                stmt.setObject(1,patient);
                try(var r=stmt.executeQuery()){assertTrue(r.next());assertEquals("WITHDRAWN",r.getString(1));assertFalse(r.getBoolean(2));assertEquals(latest,r.getLong(3));}
            }
            try(var db=admin()){exec(db,"UPDATE m07_nutrition_delivery.bindings SET authorized_until=clock_timestamp() WHERE database_login=?",login);}
            assertThrows(SQLException.class,restarted::caughtUp);
            System.out.println("PASS: approved recipient, signed HTTPS delivery, consent refusal, wrong signing key, recovery after recipient commit, single M26 effect, newest version first after an outage and expired source binding.");
        } finally {peer.stop(0);}
    }
    private static void due() throws SQLException {
        try(var db=admin()){exec(db,"UPDATE m07_nutrition_delivery.receipts SET next_attempt_at=clock_timestamp() WHERE completed_at IS NULL");}
    }
}
