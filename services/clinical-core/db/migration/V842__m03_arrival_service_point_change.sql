-- MEDICURIA V842 - M03 reception "Confirm identity" step 2 Service (drawing 4-reception.html): the receptionist may send the identified
-- arrival to another active consultation point of the facility. The arrival keeps its day queue number (unique per facility and day, V484).
-- point_changed_from keeps the point the arrival was declared for; the change is also in the arrival audit (arrival.identified) and the
-- outbox payload of the same transaction (org.medicuria.triage.ConsultationArrivals.identify). Grant: R842.
ALTER TABLE consultation_arrivals ADD COLUMN point_changed_from uuid;
ALTER TABLE consultation_arrivals ADD CONSTRAINT consultation_arrivals_point_changed_from_differs
 CHECK (point_changed_from IS NULL OR point_changed_from <> point_id);
