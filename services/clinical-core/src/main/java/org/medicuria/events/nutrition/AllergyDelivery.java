package org.medicuria.events.nutrition;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.allergy.AllergyFeedProjection;
import org.medicuria.safety.SafetyJson;

/**
 * Sends the allergy list of a patient (M07) to the kitchen's nutrition service (M26), so that a meal can be refused. {@link NutritionDeliveryMain} runs
 * it. It keeps its own receipts and never changes the shared outbox or the allergy list. The newest version of a patient goes first; a list that cannot
 * be proven complete is not sent.
 */
public final class AllergyDelivery {
    public record Scope(UUID cell, UUID tenant, UUID facility, UUID writer, String origin, String audience,
                        String issuer, String consentOrigin, String recipient) {}
    @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
    public interface Recipient {
        boolean permitted(UUID patient, Instant now);
        void send(UUID patient, UUID key, long version, Map<String,Object> feed) throws Failure;
    }
    public enum Reason { PROJECTION_MISSING, NOT_FEEDABLE, INVALID_PROJECTION, CONSENT_UNAVAILABLE,
                         TARGET_UNAVAILABLE, TARGET_REJECTED, STALE_SOURCE_VERSION, WRITER_UNAVAILABLE }
    public static final class Failure extends Exception {
        private final Reason reason;
        public Failure(Reason reason) { super(reason.name()); this.reason = reason; }
    }
    private record Event(UUID id, UUID patient, long version, int schema, String projection, int attempt) {}
    /** Longer than one consent question, one token renewal and one delivery together. */
    private static final int CLAIM_SECONDS=60;
    private final Scope scope;
    private final Connections connections;
    private final Recipient recipient;

    public AllergyDelivery(Scope scope, Connections connections, Recipient recipient) {
        this.scope=Objects.requireNonNull(scope);
        this.connections=Objects.requireNonNull(connections);
        this.recipient=Objects.requireNonNull(recipient);
    }

    @FunctionalInterface interface Work<T> { T run(Connection db) throws SQLException; }

    /**
     * Runs the work in the delivery login with short time limits. It first proves that login, grants, row security and hospital are exactly those that
     * were set up; any difference stops the delivery.
     */
    <T> T transaction(Work<T> work) throws SQLException {
        try (Connection db=connections.open()) {
            db.setAutoCommit(false);
            try {
                try (Statement s=db.createStatement()) {
                    s.execute("SET LOCAL ROLE medicuria_nutrition_delivery");
                    s.execute("SET LOCAL search_path = pg_catalog");
                    s.execute("SET LOCAL statement_timeout = '8s'");
                    s.execute("SET LOCAL lock_timeout = '2s'");
                    s.execute("SET LOCAL idle_in_transaction_session_timeout = '30s'");
                    try (ResultSet r=s.executeQuery("""
                        SELECT cell_id,tenant_id,facility_id,writer_actor,nutrition_origin,writer_audience,
                               issuer,consent_origin,consent_recipient
                        FROM m07_nutrition_delivery.bindings
                        WHERE database_login=session_user AND authorized_from<=clock_timestamp()
                          AND authorized_until>clock_timestamp()+interval '20 seconds'
                          AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname IN (session_user,current_user)
                            AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit))
                          AND (SELECT count(*) FROM pg_auth_members WHERE member=session_user::regrole)=1
                          AND EXISTS (SELECT FROM pg_auth_members WHERE member=session_user::regrole
                            AND roleid=current_user::regrole AND set_option AND NOT inherit_option AND NOT admin_option)
                          AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=current_user::regrole)
                          AND NOT has_column_privilege(current_user,'public.clinical_outbox','payload','SELECT')
                          AND NOT has_any_column_privilege(current_user,'public.clinical_outbox','UPDATE')
                          AND (SELECT count(*) FROM pg_class WHERE oid IN ('public.clinical_outbox'::regclass,
                             'public.m07_nutrition_feed_events'::regclass,'m07_nutrition_delivery.receipts'::regclass,
                             'm07_nutrition_delivery.bindings'::regclass) AND relrowsecurity AND relforcerowsecurity)=4
                          AND EXISTS (SELECT FROM pg_policy WHERE polrelid='public.clinical_outbox'::regclass
                                AND polname='nutrition_delivery_events' AND current_user::regrole=ANY(polroles))
                          AND EXISTS (SELECT FROM pg_policy WHERE polrelid='public.m07_nutrition_feed_events'::regclass
                                AND polname='nutrition_delivery_projection' AND current_user::regrole=ANY(polroles))
                        """)) {
                        if (!r.next() || !scope.equals(new Scope(uuid(r,1),uuid(r,2),uuid(r,3),uuid(r,4),r.getString(5),
                                r.getString(6),r.getString(7),r.getString(8),r.getString(9))) || r.next())
                            throw new SQLException("delivery_scope_unavailable");
                    }
                }
                T result=work.run(db);
                db.commit();
                return result;
            } catch (SQLException | RuntimeException e) {
                db.rollback();
                throw e;
            }
        }
    }
    private static UUID uuid(ResultSet r,int column) throws SQLException { return r.getObject(column,UUID.class); }

    private static final String UNCAPTURED="""
        FROM public.clinical_outbox o
        WHERE o.tenant_id=? AND o.facility_id=? AND o.event_type='allergy.list_changed' AND o.aggregate_type='allergy_list'
          AND NOT EXISTS (SELECT FROM m07_nutrition_delivery.receipts r WHERE
           (r.tenant_id,r.facility_id,r.source_event_id)=(o.tenant_id,o.facility_id,o.event_id))
        """;
    public int capture() throws SQLException {
        return transaction(db -> {
            String sql="INSERT INTO m07_nutrition_delivery.receipts(tenant_id,facility_id,source_event_id,patient_id,list_version) "
                +"SELECT o.tenant_id,o.facility_id,o.event_id,o.aggregate_id,o.aggregate_revision "+UNCAPTURED
                +" ORDER BY o.created_at,o.event_id LIMIT 100 ON CONFLICT DO NOTHING";
            try (PreparedStatement p=db.prepareStatement(sql)) {
                p.setObject(1,scope.tenant()); p.setObject(2,scope.facility());
                return p.executeUpdate();
            }
        });
    }

    /**
     * Claims one due receipt, calls M32 and M26 with no transaction open, then records the result. A worker that stops in between leaves the receipt due again after the
     * claim time. The recipient applies a repeated source event only once.
     */
    public boolean deliverOne() throws SQLException {
        Event event=claim();
        if (event==null) return false;
        Reason reason=null;
        try {
            Map<String,Object> feed=checkedFeed(event);
            if (!recipient.permitted(event.patient(),Instant.now())) throw new Failure(Reason.CONSENT_UNAVAILABLE);
            recipient.send(event.patient(),AllergyFeedProjection.sourceEventId(scope.tenant(),event.patient(),event.version()),
                           event.version(),feed);
        } catch (Failure e) { reason=e.reason; }
        record(event,reason);
        return true;
    }
    /**
     * Takes one receipt that is due. Rows held by another worker are skipped. The next attempt is moved forward first, so the receipt of a crashed
     * worker comes back by itself.
     */
    private Event claim() throws SQLException {
        return transaction(db -> {
            Event event;
            try (PreparedStatement p=db.prepareStatement("""
                    SELECT r.source_event_id,r.patient_id,r.list_version,o.schema_version,f.projection::text,least(r.attempts,2147483646)+1
                    FROM m07_nutrition_delivery.receipts r JOIN public.clinical_outbox o
                     ON (o.tenant_id,o.facility_id,o.event_id,o.aggregate_id,o.aggregate_revision)=
                        (r.tenant_id,r.facility_id,r.source_event_id,r.patient_id,r.list_version)
                    LEFT JOIN public.m07_nutrition_feed_events f
                     ON (f.tenant_id,f.facility_id,f.outbox_event_id,f.patient_id,f.list_version)=
                        (r.tenant_id,r.facility_id,r.source_event_id,r.patient_id,r.list_version)
                    WHERE r.tenant_id=? AND r.facility_id=? AND r.completed_at IS NULL AND r.next_attempt_at<=clock_timestamp()
                      -- Newest list first: an older assessment must not reach the kitchen while a later one is still waiting.
                      AND NOT EXISTS (SELECT FROM public.clinical_outbox n WHERE (n.tenant_id,n.facility_id,n.aggregate_type,n.aggregate_id)=
                            (o.tenant_id,o.facility_id,o.aggregate_type,o.aggregate_id) AND n.aggregate_revision>o.aggregate_revision
                        AND NOT EXISTS (SELECT FROM m07_nutrition_delivery.receipts d WHERE
                            (d.tenant_id,d.facility_id,d.source_event_id)=(n.tenant_id,n.facility_id,n.event_id) AND d.completed_at IS NOT NULL))
                    ORDER BY r.next_attempt_at,r.source_event_id LIMIT 1 FOR UPDATE OF r SKIP LOCKED
                    """)) {
                p.setObject(1,scope.tenant()); p.setObject(2,scope.facility());
                try (ResultSet r=p.executeQuery()) {
                    if (!r.next()) return null;
                    event=new Event(uuid(r,1),uuid(r,2),r.getLong(3),r.getInt(4),r.getString(5),r.getInt(6));
                }
            }
            try (PreparedStatement p=db.prepareStatement("""
                  UPDATE m07_nutrition_delivery.receipts SET attempts=?,next_attempt_at=clock_timestamp()+make_interval(secs=>?)
                  WHERE tenant_id=? AND facility_id=? AND source_event_id=?
                  """)) {
                p.setInt(1,event.attempt()); p.setInt(2,CLAIM_SECONDS); p.setObject(3,scope.tenant()); p.setObject(4,scope.facility()); p.setObject(5,event.id());
                if (p.executeUpdate()!=1) throw new SQLException("delivery_receipt_unavailable");
            }
            return event;
        });
    }
    /** Stores the outcome of one attempt. After a failure the next attempt waits longer each time, up to 300 seconds. */
    private void record(Event event,Reason reason) throws SQLException {
        transaction(db -> {
            String disposition=reason==null ? "DELIVERED"
                : reason==Reason.STALE_SOURCE_VERSION && laterDelivered(db,event) ? "SUPERSEDED" : null;
            // A worker whose claim ran out does not overwrite the attempt that followed, but a confirmed delivery always counts.
            try (PreparedStatement p=db.prepareStatement("""
                  UPDATE m07_nutrition_delivery.receipts SET last_error=?,
                    disposition=?,completed_at=CASE WHEN ? THEN clock_timestamp() END,
                    next_attempt_at=clock_timestamp()+ make_interval(secs=>least(300,1<<least(attempts-1,9)))
                  WHERE tenant_id=? AND facility_id=? AND source_event_id=? AND completed_at IS NULL AND (attempts=? OR ?)
                  """)) {
                p.setString(1,reason==null ? null : reason.name()); p.setString(2,disposition);
                p.setBoolean(3,disposition!=null); p.setObject(4,scope.tenant()); p.setObject(5,scope.facility()); p.setObject(6,event.id());
                p.setInt(7,event.attempt()); p.setBoolean(8,disposition!=null);
                p.executeUpdate();
            }
            return null;
        });
    }

    /** The feed must carry the id and version of the event and well-formed codes; otherwise nothing is sent. */
    @SuppressWarnings("unchecked")
    private Map<String,Object> checkedFeed(Event event) throws Failure {
        if (event.projection()==null) throw new Failure(Reason.PROJECTION_MISSING);
        try {
            Map<String,Object> envelope=SafetyJson.parseObject(event.projection());
            if ("NOT_FEEDABLE".equals(envelope.get("feedStatus"))) throw new Failure(Reason.NOT_FEEDABLE);
            if (event.schema()!=1 || !"READY".equals(envelope.get("feedStatus")) || !(envelope.get("feed") instanceof Map))
                throw new Failure(Reason.INVALID_PROJECTION);
            Map<String,Object> feed=(Map<String,Object>)envelope.get("feed");
            Set<String> fields=Set.of("sourceEventId","sourceVersion","allergenCodes","verifiedAt","state","allergyWords");
            if (!fields.containsAll(feed.keySet()) || !AllergyFeedProjection.sourceEventId(scope.tenant(),event.patient(),event.version())
                .toString().equals(feed.get("sourceEventId")) || !(feed.get("sourceVersion") instanceof Long version) || version!=event.version()
                || !(feed.get("allergenCodes") instanceof List<?> codes) || codes.size()>AllergyFeedProjection.M26_MAX_CODES ||
                codes.stream().anyMatch(c -> !(c instanceof String code) || !AllergyFeedProjection.M26_CODE.matcher(code).matches()))
                throw new Failure(Reason.INVALID_PROJECTION);
            Instant.parse((String)feed.get("verifiedAt"));
            if (feed.containsKey("state")) {
                if (!(feed.get("state") instanceof String state) || !Set.of("UNKNOWN","WITHDRAWN","LISTED","NO_KNOWN").contains(state)
                    || "LISTED".equals(state)==codes.isEmpty()) throw new Failure(Reason.INVALID_PROJECTION);
            }
            // Words come only with a list that has no codes, complete and readable, or not at all.
            if (feed.containsKey("allergyWords") && (!"WITHDRAWN".equals(feed.get("state")) || !(feed.get("allergyWords") instanceof List<?> words)
                    || words.isEmpty() || words.size()>AllergyFeedProjection.M26_MAX_CODES
                    || words.stream().anyMatch(w -> !(w instanceof String t) || t.isBlank() || t.length()>AllergyFeedProjection.WORDS_MAX)))
                throw new Failure(Reason.INVALID_PROJECTION);
            return feed;
        } catch (RuntimeException e) { throw new Failure(Reason.INVALID_PROJECTION); }
    }
    /** The checked list of a patient, for the daily news of {@link AllergyNews}. */
    Map<String,Object> checkedFeed(UUID patient,long version,int schema,String projection) throws Failure {
        return checkedFeed(new Event(null,patient,version,schema,projection,0));
    }
    Scope scope() { return scope; }
    private boolean laterDelivered(Connection db,Event event) throws SQLException {
        try (PreparedStatement p=db.prepareStatement("""
            SELECT EXISTS(SELECT FROM m07_nutrition_delivery.receipts
              WHERE tenant_id=? AND facility_id=? AND patient_id=? AND list_version>? AND disposition='DELIVERED')
            """)) {
            p.setObject(1,scope.tenant()); p.setObject(2,scope.facility()); p.setObject(3,event.patient()); p.setLong(4,event.version());
            try (ResultSet r=p.executeQuery()) { r.next(); return r.getBoolean(1); }
        }
    }

    /** A health probe independently checks visibility, uncaptured work and unacknowledged receipts. */
    public boolean caughtUp() throws SQLException {
        return transaction(db -> {
            try (PreparedStatement p=db.prepareStatement("SELECT NOT EXISTS(SELECT 1 "+UNCAPTURED+
                  ") AND NOT EXISTS(SELECT FROM m07_nutrition_delivery.receipts WHERE tenant_id=? AND facility_id=? AND completed_at IS NULL)")) {
                p.setObject(1,scope.tenant()); p.setObject(2,scope.facility()); p.setObject(3,scope.tenant()); p.setObject(4,scope.facility());
                try (ResultSet r=p.executeQuery()) { r.next(); return r.getBoolean(1); }
            }
        });
    }
}
