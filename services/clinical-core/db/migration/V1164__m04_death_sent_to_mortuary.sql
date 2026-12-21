-- MEDICURIA V1164 - M04 death record: "Body transferred to mortuary" and "Belongings listed and handed over" (2-doctor.html "Death record").
-- Both ticks were only added to the free text for the family, so the mortuary could not list who is coming. They are now two facts of the signed
-- confirmation. Additive: rows signed before this version read false. The V518 guard still refuses every UPDATE and DELETE.
ALTER TABLE death_confirmations
 ADD COLUMN sent_to_mortuary boolean NOT NULL DEFAULT false,
 ADD COLUMN belongings_listed boolean NOT NULL DEFAULT false;
-- The mortuary's list: the bodies sent to it, newest first.
CREATE INDEX death_confirmations_sent_to_mortuary ON death_confirmations (tenant_id, facility_id, confirmed_at DESC) WHERE sent_to_mortuary;
