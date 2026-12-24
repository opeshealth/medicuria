package org.medicuria.events.nutrition;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * M04 to M26 patient context (label, ward, bed, admitted, and the diet the ward wrote on the stay, V1320) in the same restricted delivery login and facility binding as {@link AllergyDelivery}.
 * It reads the immutable events V450 appends with every bed placement or end of stay, keeps its own receipts, calls M32 and M26 with no transaction
 * open, and delivers only the newest unsent state of a patient: older states of that patient are marked superseded once a newer one is confirmed.
 */
public final class ContextDelivery {
    public interface Recipient {
        boolean permitted(UUID patient, Instant now);
        void sendContext(UUID patient, UUID key, long version, Map<String,Object> context) throws AllergyDelivery.Failure;
    }
    private record Event(UUID id, UUID patient, long version, String label, String ward, String bed, boolean admitted, Instant at, int attempt, String diet, Instant dietAt) {}
    private static final int CLAIM_SECONDS=60;
    private final AllergyDelivery.Scope scope;
    private final AllergyDelivery.Connections connections;
    private final Recipient recipient;

    public ContextDelivery(AllergyDelivery.Scope scope, AllergyDelivery.Connections connections, Recipient recipient) {
        this.scope=Objects.requireNonNull(scope);
        this.connections=Objects.requireNonNull(connections);
        this.recipient=Objects.requireNonNull(recipient);
    }

    @FunctionalInterface private interface Work<T> { T run(Connection db) throws SQLException; }

    /** Same proof of login, grants, row security and hospital as {@link AllergyDelivery}: any difference stops the delivery. */
    private <T> T transaction(Work<T> work) throws SQLException {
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
                          AND NOT has_any_column_privilege(current_user,'public.m04_nutrition_context_events','UPDATE')
                          AND NOT has_any_column_privilege(current_user,'public.m04_nutrition_context_events','INSERT')
                          AND (SELECT count(*) FROM pg_class WHERE oid IN ('public.m04_nutrition_context_events'::regclass,
                             'm07_nutrition_delivery.context_receipts'::regclass,'m07_nutrition_delivery.bindings'::regclass)
                             AND relrowsecurity AND relforcerowsecurity)=3
                          AND EXISTS (SELECT FROM pg_policy WHERE polrelid='public.m04_nutrition_context_events'::regclass
                                AND polname='nutrition_delivery_context' AND current_user::regrole=ANY(polroles))
                        """)) {
                        if (!r.next() || !scope.equals(new AllergyDelivery.Scope(uuid(r,1),uuid(r,2),uuid(r,3),uuid(r,4),r.getString(5),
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
        FROM public.m04_nutrition_context_events e
        WHERE e.tenant_id=? AND e.facility_id=?
          AND NOT EXISTS (SELECT FROM m07_nutrition_delivery.context_receipts r WHERE
           (r.tenant_id,r.facility_id,r.event_id)=(e.tenant_id,e.facility_id,e.event_id))
        """;
    /** Opens a receipt for each event not yet seen. A bounded number per pass keeps a long outage from starving delivery. */
    public int capture() throws SQLException {
        return transaction(db -> {
            String sql="INSERT INTO m07_nutrition_delivery.context_receipts(tenant_id,facility_id,event_id,patient_id,context_version) "
                +"SELECT e.tenant_id,e.facility_id,e.event_id,e.patient_id,e.context_version "+UNCAPTURED
                +" ORDER BY e.context_version LIMIT 200 ON CONFLICT DO NOTHING";
            try (PreparedStatement p=db.prepareStatement(sql)) {
                p.setObject(1,scope.tenant()); p.setObject(2,scope.facility());
                return p.executeUpdate();
            }
        });
    }

    /** Claims the newest due state of one patient, calls M32 and M26 with no transaction open, then records the result. */
    public boolean deliverOne() throws SQLException {
        Event event=claim();
        if (event==null) return false;
        AllergyDelivery.Reason reason=null;
        try {
            if (!recipient.permitted(event.patient(),Instant.now())) throw new AllergyDelivery.Failure(AllergyDelivery.Reason.CONSENT_UNAVAILABLE);
            recipient.sendContext(event.patient(),event.id(),event.version(),body(event));
        } catch (AllergyDelivery.Failure e) { reason=reason(e); }
        record(event,reason);
        return true;
    }
    private static AllergyDelivery.Reason reason(AllergyDelivery.Failure failure) {
        return AllergyDelivery.Reason.valueOf(failure.getMessage());
    }
    private static Map<String,Object> body(Event e) {
        Map<String,Object> m=new LinkedHashMap<>();
        m.put("sourceEventId",e.id().toString()); m.put("identityVersion",e.version()); m.put("patientLabel",e.label());
        m.put("wardCode",e.ward()); m.put("bedCode",e.bed()); m.put("admitted",e.admitted()); m.put("verifiedAt",e.at().toString());
        if (e.diet()!=null) { m.put("wardDiet",e.diet()); m.put("wardDietAt",e.dietAt().toString()); }
        return m;
    }
    /** Takes one receipt that is due, skips rows held by another worker, and moves the next attempt forward first so that a crash loses nothing. */
    private Event claim() throws SQLException {
        return transaction(db -> {
            Event event;
            try (PreparedStatement p=db.prepareStatement("""
                    SELECT r.event_id,r.patient_id,r.context_version,e.patient_label,e.ward_code,e.bed_code,e.admitted,e.occurred_at,
                           least(r.attempts,2147483646)+1,e.ward_diet,e.ward_diet_at
                    FROM m07_nutrition_delivery.context_receipts r JOIN public.m04_nutrition_context_events e
                     ON (e.tenant_id,e.facility_id,e.event_id)=(r.tenant_id,r.facility_id,r.event_id)
                    WHERE r.tenant_id=? AND r.facility_id=? AND r.completed_at IS NULL AND r.next_attempt_at<=clock_timestamp()
                      -- Newest state first: an older location must not reach the kitchen while a later one is still waiting.
                      AND NOT EXISTS (SELECT FROM m07_nutrition_delivery.context_receipts n WHERE (n.tenant_id,n.facility_id,n.patient_id)=
                            (r.tenant_id,r.facility_id,r.patient_id) AND n.context_version>r.context_version AND n.completed_at IS NULL)
                    ORDER BY r.next_attempt_at,r.event_id LIMIT 1 FOR UPDATE OF r SKIP LOCKED
                    """)) {
                p.setObject(1,scope.tenant()); p.setObject(2,scope.facility());
                try (ResultSet r=p.executeQuery()) {
                    if (!r.next()) return null;
                    event=new Event(uuid(r,1),uuid(r,2),r.getLong(3),r.getString(4),r.getString(5),r.getString(6),r.getBoolean(7),
                        r.getObject(8,java.time.OffsetDateTime.class).toInstant(),r.getInt(9),r.getString(10),
                        r.getString(10)==null ? null : r.getObject(11,java.time.OffsetDateTime.class).toInstant());
                }
            }
            try (PreparedStatement p=db.prepareStatement("""
                  UPDATE m07_nutrition_delivery.context_receipts SET attempts=?,next_attempt_at=clock_timestamp()+make_interval(secs=>?)
                  WHERE tenant_id=? AND facility_id=? AND event_id=?
                  """)) {
                p.setInt(1,event.attempt()); p.setInt(2,CLAIM_SECONDS); p.setObject(3,scope.tenant()); p.setObject(4,scope.facility()); p.setObject(5,event.id());
                if (p.executeUpdate()!=1) throw new SQLException("delivery_receipt_unavailable");
            }
            return event;
        });
    }
    /** Stores the outcome of one attempt. After a failure the next attempt waits longer each time, up to 300 seconds. */
    private void record(Event event,AllergyDelivery.Reason reason) throws SQLException {
        transaction(db -> {
            String disposition=reason==null ? "DELIVERED"
                : reason==AllergyDelivery.Reason.STALE_SOURCE_VERSION && laterDelivered(db,event) ? "SUPERSEDED" : null;
            try (PreparedStatement p=db.prepareStatement("""
                  UPDATE m07_nutrition_delivery.context_receipts SET last_error=?,
                    disposition=?,completed_at=CASE WHEN ? THEN clock_timestamp() END,
                    next_attempt_at=clock_timestamp()+ make_interval(secs=>least(300,1<<least(attempts-1,9)))
                  WHERE tenant_id=? AND facility_id=? AND event_id=? AND completed_at IS NULL AND (attempts=? OR ?)
                  """)) {
                p.setString(1,reason==null ? null : reason.name()); p.setString(2,disposition);
                p.setBoolean(3,disposition!=null); p.setObject(4,scope.tenant()); p.setObject(5,scope.facility()); p.setObject(6,event.id());
                p.setInt(7,event.attempt()); p.setBoolean(8,disposition!=null);
                p.executeUpdate();
            }
            if ("DELIVERED".equals(disposition)) {
                // An older state of the same patient never needs to reach the kitchen once a newer one has.
                try (PreparedStatement p=db.prepareStatement("""
                      UPDATE m07_nutrition_delivery.context_receipts SET disposition='SUPERSEDED',completed_at=clock_timestamp()
                      WHERE tenant_id=? AND facility_id=? AND patient_id=? AND context_version<? AND completed_at IS NULL
                      """)) {
                    p.setObject(1,scope.tenant()); p.setObject(2,scope.facility()); p.setObject(3,event.patient()); p.setLong(4,event.version());
                    p.executeUpdate();
                }
            }
            return null;
        });
    }
    private boolean laterDelivered(Connection db,Event event) throws SQLException {
        try (PreparedStatement p=db.prepareStatement("""
            SELECT EXISTS(SELECT FROM m07_nutrition_delivery.context_receipts
              WHERE tenant_id=? AND facility_id=? AND patient_id=? AND context_version>? AND disposition='DELIVERED')
            """)) {
            p.setObject(1,scope.tenant()); p.setObject(2,scope.facility()); p.setObject(3,event.patient()); p.setLong(4,event.version());
            try (ResultSet r=p.executeQuery()) { r.next(); return r.getBoolean(1); }
        }
    }

    /** A health probe: every event has a receipt and every receipt is closed. */
    public boolean caughtUp() throws SQLException {
        return transaction(db -> {
            try (PreparedStatement p=db.prepareStatement("SELECT NOT EXISTS(SELECT 1 "+UNCAPTURED+
                  ") AND NOT EXISTS(SELECT FROM m07_nutrition_delivery.context_receipts WHERE tenant_id=? AND facility_id=? AND completed_at IS NULL)")) {
                p.setObject(1,scope.tenant()); p.setObject(2,scope.facility()); p.setObject(3,scope.tenant()); p.setObject(4,scope.facility());
                try (ResultSet r=p.executeQuery()) { r.next(); return r.getBoolean(1); }
            }
        });
    }
}
