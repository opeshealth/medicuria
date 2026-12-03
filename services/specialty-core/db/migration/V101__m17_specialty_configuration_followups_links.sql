-- M17: maker-checker configuration (ships EMPTY), follow-ups, shared order/result links, RLS and grants.
BEGIN;
CREATE TABLE medicuria_specialty.package_activations(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 package_code varchar(24) NOT NULL CHECK(package_code IN('OBGYN','PEDIATRICS_NEONATOLOGY','CARDIOLOGY',
  'DENTISTRY','DERMATOLOGY','ENDOCRINOLOGY_CHRONIC','ONCOLOGY','REHABILITATION')),
 protocol_ref varchar(240) NOT NULL CHECK(length(trim(protocol_ref))>=3),
 status varchar(12) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','ACTIVE','SUSPENDED')),
 version bigint NOT NULL DEFAULT 1,proposed_by uuid NOT NULL,approved_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,package_code),UNIQUE(cell_id,facility_id,id),
 CHECK(status='PROPOSED' OR (approved_by IS NOT NULL AND approved_by<>proposed_by))
);
CREATE TABLE medicuria_specialty.pathways(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 package_code varchar(24) NOT NULL,pathway_code varchar(64) NOT NULL CHECK(pathway_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 pathway_version int NOT NULL CHECK(pathway_version>=1),
 label_en varchar(160) NOT NULL,label_fr varchar(160) NOT NULL,
 protocol_ref varchar(240) NOT NULL CHECK(length(trim(protocol_ref))>=3),
 status varchar(12) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','RETIRED')),
 version bigint NOT NULL DEFAULT 1,proposed_by uuid NOT NULL,approved_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,package_code,pathway_code,pathway_version),UNIQUE(cell_id,facility_id,id),
 CHECK(status='PROPOSED' OR (approved_by IS NOT NULL AND approved_by<>proposed_by))
);
CREATE TABLE medicuria_specialty.closure_reasons(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 code varchar(64) NOT NULL CHECK(code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 label_en varchar(160) NOT NULL,label_fr varchar(160) NOT NULL,active boolean NOT NULL DEFAULT true,
 configured_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,code)
);
ALTER TABLE medicuria_specialty.episodes
 ADD FOREIGN KEY(cell_id,facility_id,pathway_id) REFERENCES medicuria_specialty.pathways(cell_id,facility_id,id);
CREATE TABLE medicuria_specialty.followups(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,episode_id uuid NOT NULL,
 due_on date NOT NULL,purpose_code varchar(64) NOT NULL CHECK(purpose_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 status varchar(10) NOT NULL DEFAULT 'SCHEDULED' CHECK(status IN('SCHEDULED','COMPLETED','MISSED')),
 scheduled_by uuid NOT NULL,resolved_by uuid,resolved_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,episode_id) REFERENCES medicuria_specialty.episodes(cell_id,facility_id,id),
 CHECK(status='SCHEDULED' OR (resolved_by IS NOT NULL AND resolved_at IS NOT NULL))
);
CREATE INDEX m17_followup_due ON medicuria_specialty.followups(cell_id,facility_id,status,due_on);
CREATE TABLE medicuria_specialty.order_links(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,episode_id uuid NOT NULL,
 link_kind varchar(10) NOT NULL CHECK(link_kind IN('ORDER','RESULT','REFERRAL')),
 owner_module varchar(4) NOT NULL CHECK(owner_module ~ '^M[0-9]{2}$' AND owner_module<>'M17'),
 external_ref uuid NOT NULL,linked_by uuid NOT NULL,linked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,episode_id) REFERENCES medicuria_specialty.episodes(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,episode_id,link_kind,external_ref)
);
CREATE TRIGGER m17_link_immutable BEFORE UPDATE OR DELETE ON medicuria_specialty.order_links
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.immutable();
CREATE FUNCTION medicuria_specialty.followup_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE s text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm17_followup_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  SELECT status INTO s FROM medicuria_specialty.episodes WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.episode_id;
  IF s IS DISTINCT FROM 'TREATMENT_FOLLOWUP' THEN RAISE EXCEPTION 'm17_followup_requires_treatment_phase' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF OLD.status<>'SCHEDULED' OR NEW.status NOT IN('COMPLETED','MISSED')
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.episode_id,NEW.due_on,NEW.purpose_code,NEW.scheduled_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.episode_id,OLD.due_on,OLD.purpose_code,OLD.scheduled_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm17_invalid_followup_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_followup_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_specialty.followups
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.followup_guard();
CREATE FUNCTION medicuria_specialty.config_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm17_config_delete_denied' USING ERRCODE='23514';END IF;
 IF NEW.version<>OLD.version+1 OR NEW.proposed_by<>OLD.proposed_by OR NEW.protocol_ref<>OLD.protocol_ref
  OR NEW.id<>OLD.id OR NEW.package_code<>OLD.package_code THEN
  RAISE EXCEPTION 'm17_config_rebind_denied' USING ERRCODE='23514';END IF;
 IF TG_TABLE_NAME='package_activations' AND NOT((OLD.status='PROPOSED' AND NEW.status='ACTIVE')
   OR (OLD.status='ACTIVE' AND NEW.status='SUSPENDED') OR (OLD.status='SUSPENDED' AND NEW.status='ACTIVE'))
  THEN RAISE EXCEPTION 'm17_invalid_activation_transition' USING ERRCODE='23514';END IF;
 IF TG_TABLE_NAME='pathways' AND NOT((OLD.status='PROPOSED' AND NEW.status='APPROVED')
   OR (OLD.status='APPROVED' AND NEW.status='RETIRED'))
  THEN RAISE EXCEPTION 'm17_invalid_pathway_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_activation_guard BEFORE UPDATE OR DELETE ON medicuria_specialty.package_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.config_guard();
CREATE TRIGGER m17_pathway_guard BEFORE UPDATE OR DELETE ON medicuria_specialty.pathways
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.config_guard();
CREATE FUNCTION medicuria_specialty.reason_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR NEW.code<>OLD.code OR NEW.label_en<>OLD.label_en OR NEW.label_fr<>OLD.label_fr
  OR NEW.configured_by<>OLD.configured_by THEN RAISE EXCEPTION 'm17_reason_rebind_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_reason_guard BEFORE UPDATE OR DELETE ON medicuria_specialty.closure_reasons
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.reason_guard();
DO $policy$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['episodes','assessments','transition_events','commands','audit_events','outbox',
  'package_activations','pathways','closure_reasons','followups','order_links'] LOOP
  EXECUTE format('ALTER TABLE medicuria_specialty.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_specialty.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY scope ON medicuria_specialty.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true)
   AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true)
   AND facility_id::text=current_setting(''medicuria.facility'',true))',tbl);
 END LOOP;
END $policy$;
GRANT USAGE ON SCHEMA medicuria_specialty TO medicuria_specialty_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA medicuria_specialty TO medicuria_specialty_runtime;
GRANT INSERT,UPDATE ON medicuria_specialty.episodes,medicuria_specialty.commands,
 medicuria_specialty.package_activations,medicuria_specialty.pathways,medicuria_specialty.closure_reasons,
 medicuria_specialty.followups TO medicuria_specialty_runtime;
GRANT INSERT ON medicuria_specialty.assessments,medicuria_specialty.transition_events,
 medicuria_specialty.audit_events,medicuria_specialty.outbox,medicuria_specialty.order_links TO medicuria_specialty_runtime;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA medicuria_specialty FROM PUBLIC;
COMMIT;
