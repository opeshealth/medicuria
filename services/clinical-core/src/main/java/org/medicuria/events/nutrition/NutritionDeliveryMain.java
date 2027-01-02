package org.medicuria.events.nutrition;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;
import org.medicuria.safety.IssuedServiceToken;

/** Delivery for an independently commissioned facility: "run" keeps going, "once" does one bounded pass, "status" only reports. No credentials in logs. */
public final class NutritionDeliveryMain {
    private static final Duration PAUSE=Duration.ofSeconds(10);
    private NutritionDeliveryMain() {}
    private static String required(Map<String,String> env, String key) {
        String value=env.get("MEDICURIA_NUTRITION_RELAY_"+key);
        if (value==null || value.isBlank()) throw new IllegalArgumentException("missing_delivery_configuration");
        return value;
    }
    private static String databaseUrl(Map<String,String> env) {
        String host=required(env,"DB_HOST"), database=required(env,"DB_NAME");
        if (!host.matches("[A-Za-z0-9.-]{1,253}") || !database.matches("[a-z][a-z0-9_]{0,62}"))
            throw new IllegalArgumentException("invalid_database_address");
        int port=Integer.parseInt(required(env,"DB_PORT"));
        if (port<1 || port>65535) throw new IllegalArgumentException("invalid_database_port");
        return "jdbc:postgresql://"+host+":"+port+"/"+database;
    }
    /** The allergy feed and the patient context feed share one worker, one login, one writer token and one consent decision. */
    record Relays(AllergyDelivery allergy, ContextDelivery context, AllergyNews news) {}
    static Relays create(Map<String,String> env) throws Exception {
        var scope=new AllergyDelivery.Scope(
            UUID.fromString(required(env,"CELL")), UUID.fromString(required(env,"TENANT")),
            UUID.fromString(required(env,"FACILITY")), UUID.fromString(required(env,"WRITER_ACTOR")),
            required(env,"ORIGIN"),required(env,"AUDIENCE"),required(env,"ISSUER"),
            required(env,"CONSENT_ORIGIN"),required(env,"RECIPIENT"));
        boolean issued=env.containsKey("MEDICURIA_NUTRITION_RELAY_WRITER_TOKEN_ENDPOINT");
        if (issued==env.containsKey("MEDICURIA_NUTRITION_RELAY_WRITER_TOKEN_FILE")) throw new IllegalArgumentException("one_writer_token_source");
        var http=issued
            ? NutritionDeliveryHttp.fromConfig(scope,new IssuedServiceToken(scope.issuer(),required(env,"WRITER_TOKEN_ENDPOINT"),
                required(env,"WRITER_CLIENT_ID"),Path.of(required(env,"WRITER_CLIENT_SECRET_FILE")),scope.audience(),Clock.systemUTC()),env)
            : NutritionDeliveryHttp.fromConfig(scope,Path.of(required(env,"WRITER_TOKEN_FILE")),env);
        String dbUrl=databaseUrl(env);
        var options=new Properties();
        options.setProperty("user",required(env,"DB_LOGIN"));
        options.setProperty("password",Files.readString(Path.of(required(env,"DB_PASSWORD_FILE"))).strip());
        options.setProperty("sslmode","verify-full");
        options.setProperty("sslrootcert",required(env,"DB_CA_FILE"));
        options.setProperty("logServerErrorDetail","false");
        options.setProperty("connectTimeout","4");
        options.setProperty("socketTimeout","25");
        if (options.getProperty("password").isEmpty()) throw new IllegalArgumentException("missing_database_credential");
        // Pooled: each pass used to open a new verify-full TLS connection. Both relays set their role and limits with SET LOCAL, so nothing outlives a transaction.
        var pool=org.medicuria.persistence.PooledDataSource.secondary("nutrition-delivery",dbUrl,options,env,"MEDICURIA_NUTRITION_RELAY_DB_POOL_SIZE",2);
        AllergyDelivery.Connections connections=pool::getConnection;
        var lists=new AllergyDelivery(scope,connections,http);
        return new Relays(lists,new ContextDelivery(scope,connections,http),new AllergyNews(lists,http,Clock.systemUTC()));
    }
    /** moved is told after every receipt, so a long queue is not taken for a worker that hangs. */
    private static boolean pass(Relays relays, Runnable moved) throws Exception {
        // The context feed is attempted even when the allergy feed fails, and the other way round; either failure is reported.
        Exception failure=null;
        boolean current=true;
        try {
            relays.allergy().capture();
            for (int i=0;i<100 && relays.allergy().deliverOne();i++) moved.run(); // each receipt is claimed on its own
            current&=relays.allergy().caughtUp();
        } catch (Exception e) { failure=e; }
        try {
            relays.context().capture();
            for (int i=0;i<100 && relays.context().deliverOne();i++) moved.run();
            current&=relays.context().caughtUp();
        } catch (Exception e) { if (failure==null) failure=e; }
        // Last: the kitchen first knows the bed and the list, then hears that the list still stands.
        try { relays.news().tell(moved); } catch (Exception e) { if (failure==null) failure=e; }
        if (failure!=null) throw failure;
        return current;
    }
    private static boolean status(Relays relays) throws Exception {
        return relays.allergy().caughtUp() & relays.context().caughtUp();
    }
    /** A failed pass is reported and tried again. Only a change of state is printed, never a credential or a patient. */
    private static void run(Relays relay, WorkerHealth health) throws InterruptedException {
        String last="";
        while (true) {
            String now;
            // A round that fails is not told as a finished one: no page shows the state of this worker, so its health is the only sign.
            try { now=pass(relay,()->health.moved(PAUSE)) ? "nutrition_delivery_current" : "nutrition_delivery_pending"; health.moved(PAUSE); }
            catch (Exception e) { now="nutrition_delivery_unavailable"; }
            if (!now.equals(last)) System.out.println(last=now);
            Thread.sleep(PAUSE);
        }
    }
    /** Exit code 0: everything is delivered. 2: something still waits. 1: the run failed. */
    public static void main(String[] args) {
        int code=1;
        try {
            if (args.length!=1 || !(Set.of("run","once","status").contains(args[0])))
                throw new IllegalArgumentException("invalid_mode");
            var relay=create(System.getenv());
            if (args[0].equals("run")) run(relay,WorkerHealth.start(System.getenv(WorkerHealth.PORT)));
            boolean caughtUp=args[0].equals("once") ? pass(relay,()->{}) : status(relay);
            System.out.println(caughtUp ? "nutrition_delivery_current" : "nutrition_delivery_pending");
            code=caughtUp ? 0 : 2;
        } catch (Exception e) {
            System.err.println("nutrition_delivery_unavailable");
        }
        System.exit(code);
    }
}
