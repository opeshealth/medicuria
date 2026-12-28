-- MEDICURIA V1850 (M25, additive): the trips of the pages keep two rules that the trips of the dispatch board already have.
--  * One vehicle, one open trip (V004: one_active_trip per vehicle). An assignment starts no trip while its vehicle is on another open trip of the pages,
--    or on (or kept for) an open trip of the dispatch board. The same for a crew member whose name is written on the assignment of another open trip of the
--    pages. As on the board, a reason does not open the way: the other trip is finished first, or another vehicle is chosen.
--    The crew is written by hand: names are compared whole. A word that names a job and no person ("Driver", "Infirmier") is not compared.
--  * Setting transport_handover_check (V1329, ships 0): while it is 1, "Hand over patient" needs the patient's consent and the acceptance of the receiving
--    hospital, both current, not withdrawn and issued by neither the person who recorded the trip nor the person who hands over. The pages cannot say that a trip
--    carries no patient, so each of them counts as a patient trip. The rule in force is stamped on the step.
-- The database reads the settings and the trips itself, never what the writer sent. Stored rows are not changed. The earlier service keeps working; what it
-- sends against these rules is refused as a conflict. Needs V035, V920, V1298, V1326, V1329. Undo: U1850.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE FUNCTION medicuria_operations.m25_crew_names(p_crew text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $f$
 SELECT coalesce(array_agg(DISTINCT q.n),'{}') FROM (
  SELECT lower(regexp_replace(btrim(x,E' \t\r'),'\s+',' ','g')) AS n FROM regexp_split_to_table(coalesce(p_crew,''),'[,;/&+\n]|\s+(?:and|et)\s+','i') AS x) q
 WHERE q.n ~ '[^0-9 .?-]{2}'
  AND q.n !~* '^[0-9 ]*(ambulance )?(crew|team|driver|nurse|paramedic|doctor|midwife|porter|none|unknown|[éÉe]quipe|[éÉe]quipage|chauffeur|conducteur|conductrice|infirmi(er|[èÈe]re)|ambulanci(er|[èÈe]re)|m[éÉe]decin|docteur|sage-femme|brancardier|aucun|inconnu)s?$'
$f$;

-- Why this assignment may not start its trip now: vehicle_on_other_trip_ or crew_on_other_trip_ and the number of that trip as the lists show it; null: it may.
-- One departure at a time per hospital: the lock is kept until the transaction ends, so two dispatchers never send one vehicle together.
CREATE FUNCTION medicuria_operations.m25_other_open_trip(p_cell uuid,p_facility uuid,p_assignment uuid) RETURNS text LANGUAGE plpgsql VOLATILE AS $f$
DECLARE plate text; crew text[]; other uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('m25-departure|'||p_cell||'|'||p_facility,0));
 SELECT upper(regexp_replace(btrim(c.fields->>'f1'),'\s+',' ','g')),medicuria_operations.m25_crew_names(c.fields->>'f2') INTO plate,crew
  FROM medicuria_operations.transport_register_cases c WHERE c.cell_id=p_cell AND c.facility_id=p_facility AND c.id=p_assignment AND c.screen='assign';
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT t.id INTO other FROM medicuria_operations.transport_register_cases t
  JOIN medicuria_operations.transport_register_cases s ON s.cell_id=t.cell_id AND s.facility_id=t.facility_id AND s.id=t.source_case
  WHERE t.cell_id=p_cell AND t.facility_id=p_facility AND t.screen='trips' AND t.status IN('SENT','PROGRESS') AND s.id<>p_assignment
   AND upper(regexp_replace(btrim(s.fields->>'f1'),'\s+',' ','g'))=plate ORDER BY t.created_at LIMIT 1;
 IF other IS NULL THEN
  SELECT a.item_id INTO other FROM medicuria_operations.transport_assignments a
   JOIN medicuria_operations.items v ON v.cell_id=a.cell_id AND v.facility_id=a.facility_id AND v.id::text=lower(a.vehicle_ref) AND v.module_id='M25'
   WHERE a.cell_id=p_cell AND a.facility_id=p_facility AND a.active AND upper(regexp_replace(btrim(v.fields->>'plate'),'\s+',' ','g'))=plate LIMIT 1;
 END IF;
 IF other IS NOT NULL THEN RETURN 'vehicle_on_other_trip_'||upper(left(other::text,8)); END IF;
 SELECT t.id INTO other FROM medicuria_operations.transport_register_cases t
  JOIN medicuria_operations.transport_register_cases s ON s.cell_id=t.cell_id AND s.facility_id=t.facility_id AND s.id=t.source_case
  WHERE t.cell_id=p_cell AND t.facility_id=p_facility AND t.screen='trips' AND t.status IN('SENT','PROGRESS') AND s.id<>p_assignment
   AND medicuria_operations.m25_crew_names(s.fields->>'f2') && crew ORDER BY t.created_at LIMIT 1;
 IF other IS NOT NULL THEN RETURN 'crew_on_other_trip_'||upper(left(other::text,8)); END IF;
 RETURN NULL;
END $f$;
CREATE FUNCTION medicuria_operations.m25_register_trip_start() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE refusal text;
BEGIN
 refusal:=medicuria_operations.m25_other_open_trip(NEW.cell_id,NEW.facility_id,NEW.source_case);
 IF refusal IS NOT NULL THEN RAISE EXCEPTION 'm25_%',refusal USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m25_register_trip_start BEFORE INSERT ON medicuria_operations.transport_register_cases
 FOR EACH ROW WHEN (NEW.screen='trips' AND NEW.source_case IS NOT NULL) EXECUTE FUNCTION medicuria_operations.m25_register_trip_start();

ALTER TABLE medicuria_operations.transport_register_steps ADD COLUMN handover_check_required boolean;
COMMENT ON COLUMN medicuria_operations.transport_register_steps.handover_check_required IS 'Hand over patient only: whether the hospital asked for consent and acceptance then (transport_handover_check)';
-- The proof that is missing for this handover; null: none, or the hospital does not ask.
CREATE FUNCTION medicuria_operations.m25_register_handover_refusal(p_cell uuid,p_facility uuid,p_trip uuid,p_creator uuid,p_actor uuid) RETURNS text LANGUAGE plpgsql STABLE AS $f$
DECLARE kind text;
BEGIN
 IF medicuria_operations.hospital_setting(p_cell,p_facility,'M25','transport_handover_check',0)<>1 THEN RETURN NULL; END IF;
 FOREACH kind IN ARRAY ARRAY['PATIENT_TRANSFER_CONSENT','RECEIVING_FACILITY_ACCEPTANCE'] LOOP
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.transport_transfer_proofs p WHERE p.cell_id=p_cell AND p.facility_id=p_facility AND p.trip_ref=p_trip AND p.proof_kind=kind
    AND p.revoked_at IS NULL AND p.approver_id<>p_creator AND p.approver_id<>p_actor AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp()) THEN
   RETURN CASE kind WHEN 'PATIENT_TRANSFER_CONSENT' THEN 'patient_transfer_consent_required' ELSE 'receiving_facility_acceptance_required' END;
  END IF;
 END LOOP;
 RETURN NULL;
END $f$;
CREATE FUNCTION medicuria_operations.m25_register_handover_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE refusal text;
BEGIN
 IF NOT(NEW.screen='trips' AND NEW.step='a2') THEN NEW.handover_check_required:=NULL; RETURN NEW; END IF;
 NEW.handover_check_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M25','transport_handover_check',0)=1;
 refusal:=medicuria_operations.m25_register_handover_refusal(NEW.cell_id,NEW.facility_id,NEW.case_id,NEW.case_creator,NEW.actor_id);
 IF refusal IS NOT NULL THEN RAISE EXCEPTION 'm25_%',refusal USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER b_m25_register_handover_check BEFORE INSERT ON medicuria_operations.transport_register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m25_register_handover_check();

REVOKE ALL ON FUNCTION medicuria_operations.m25_crew_names(text),medicuria_operations.m25_other_open_trip(uuid,uuid,uuid),medicuria_operations.m25_register_trip_start(),
 medicuria_operations.m25_register_handover_refusal(uuid,uuid,uuid,uuid,uuid),medicuria_operations.m25_register_handover_check() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m25_crew_names(text),medicuria_operations.m25_other_open_trip(uuid,uuid,uuid),
 medicuria_operations.m25_register_handover_refusal(uuid,uuid,uuid,uuid,uuid) TO medicuria_operations_runtime;
COMMIT;
