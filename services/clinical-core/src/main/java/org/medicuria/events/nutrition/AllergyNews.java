package org.medicuria.events.nutrition;

import java.sql.*;
import java.time.*;
import java.util.*;

/**
 * Tells the kitchen that the allergy list of each patient in a bed is still the same, read from the record at that moment. Without it a tray is refused
 * from the second day of a stay until somebody confirms the same allergies again. A changed list is not news: {@link AllergyDelivery} sends it.
 */
public final class AllergyNews {
    public interface Recipient {
        boolean permitted(UUID patient, Instant now);
        void sendNews(UUID patient, UUID key, long version, Map<String,Object> news) throws AllergyDelivery.Failure;
    }
    /** Twice a day, so that one lost message does not stop a meal the next day. */
    static final Duration EVERY=Duration.ofHours(12);
    /** The time between two looks at the ward, and before a refused message is tried again. */
    static final Duration LOOK=Duration.ofMinutes(5);
    private record Bed(UUID patient, long version, int schema, String projection) {}
    private final AllergyDelivery lists;
    private final Recipient recipient;
    private final Clock clock;
    /** Kept in memory: after a restart everybody is told once more, which changes nothing at the kitchen. */
    private final Map<UUID,Instant> told=new HashMap<>();
    private Instant nextLook=Instant.MIN;

    public AllergyNews(AllergyDelivery lists, Recipient recipient, Clock clock) {
        this.lists=lists;
        this.recipient=recipient;
        this.clock=clock;
    }

    /**
     * Sends what is due and says how many patients were told. A patient whose message is refused is tried again at the next look; the others still get
     * theirs. moved is told after every patient, so a full ward is not taken for a worker that hangs.
     */
    public int tell(Runnable moved) throws SQLException {
        Instant now=clock.instant();
        if (now.isBefore(nextLook)) return 0;
        nextLook=now.plus(LOOK);
        List<Bed> beds=inBeds();
        Set<UUID> present=new HashSet<>();
        for (Bed b:beds) present.add(b.patient());
        told.keySet().retainAll(present);
        int sent=0;
        for (Bed b:beds) {
            Instant last=told.get(b.patient());
            if (last!=null && clock.instant().isBefore(last.plus(EVERY))) continue;
            try {
                Map<String,Object> feed=lists.checkedFeed(b.patient(),b.version(),b.schema(),b.projection());
                if (!recipient.permitted(b.patient(),clock.instant())) continue;
                Map<String,Object> news=new LinkedHashMap<>();
                news.put("sourceVersion",b.version());
                news.put("allergenCodes",feed.get("allergenCodes"));
                news.put("readAt",now.toString());
                recipient.sendNews(b.patient(),UUID.randomUUID(),b.version(),news);
                told.put(b.patient(),now);
                sent++;
            } catch (AllergyDelivery.Failure e) {
                // The kitchen keeps refusing the tray, as without news. A kitchen that does not answer is not asked again for every other patient.
                if (AllergyDelivery.Reason.TARGET_UNAVAILABLE.name().equals(e.getMessage())) break;
            }
            moved.run();
        }
        return sent;
    }

    /** Patients in a bed whose newest list is known and already at the kitchen. A list that is unknown, withdrawn without words or still on its way is left out. */
    private List<Bed> inBeds() throws SQLException {
        return lists.transaction(db -> {
            List<Bed> out=new ArrayList<>();
            try (PreparedStatement p=db.prepareStatement("""
                    SELECT f.patient_id,f.list_version,o.schema_version,f.projection::text
                    FROM (SELECT DISTINCT ON (patient_id) patient_id,admitted FROM public.m04_nutrition_context_events
                          WHERE tenant_id=? AND facility_id=? ORDER BY patient_id,context_version DESC) c
                    JOIN public.clinical_outbox o ON o.tenant_id=? AND o.facility_id=? AND o.aggregate_type='allergy_list'
                     AND o.event_type='allergy.list_changed' AND o.aggregate_id=c.patient_id
                    JOIN public.m07_nutrition_feed_events f ON (f.tenant_id,f.facility_id,f.outbox_event_id,f.patient_id,f.list_version)=
                        (o.tenant_id,o.facility_id,o.event_id,o.aggregate_id,o.aggregate_revision)
                    JOIN m07_nutrition_delivery.receipts r ON (r.tenant_id,r.facility_id,r.source_event_id)=(o.tenant_id,o.facility_id,o.event_id)
                     AND r.disposition='DELIVERED'
                    WHERE c.admitted AND (COALESCE(f.projection->'feed'->>'state','LISTED') IN ('LISTED','NO_KNOWN')
                        OR f.projection->'feed'->'allergyWords' IS NOT NULL)
                      AND NOT EXISTS (SELECT FROM public.clinical_outbox n WHERE (n.tenant_id,n.facility_id,n.aggregate_type,n.aggregate_id)=
                            (o.tenant_id,o.facility_id,o.aggregate_type,o.aggregate_id) AND n.aggregate_revision>o.aggregate_revision)
                    ORDER BY f.patient_id
                    """)) {
                for (int i=1;i<=4;i+=2) { p.setObject(i,lists.scope().tenant()); p.setObject(i+1,lists.scope().facility()); }
                try (ResultSet r=p.executeQuery()) {
                    while (r.next()) out.add(new Bed(r.getObject(1,UUID.class),r.getLong(2),r.getInt(3),r.getString(4)));
                }
            }
            return out;
        });
    }
}
