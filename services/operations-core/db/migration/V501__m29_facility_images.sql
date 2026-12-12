-- MEDICURIA V501 (M29, additive): the hospital's own print images, uploaded by an administrator in the hospital settings: a logo
-- (document header), an official seal or stamp (next to the signature block) and a watermark (faintly behind printed content).
-- One current image per kind and facility, stored as bytes with their media type and SHA-256 digest. Only PNG and JPEG are stored:
-- the service checks the magic bytes, never a file name, and an SVG is rasterised to PNG by the browser before upload, so no SVG
-- markup is ever stored or served. 1 MiB at most per image.
-- Every replace or removal names a reason and a command id, advances the version by one and writes a permanent row to
-- facility_setting_history (module M29, key facility_image_<kind>) in the same transaction, like every other facility setting; that
-- history is already forwarded to M34 by the audit relay (ops.facility-settings). The history holds the media type, size and digest,
-- never the bytes. A removal keeps the row with no content, so the version keeps counting.
-- The legacy logo and seal columns of facility_profile_versions (V195, V219) stay as they are; applications prefer this table.
BEGIN;
CREATE TABLE medicuria_operations.facility_images(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(12) NOT NULL CHECK(kind IN('logo','seal','watermark')),
 media_type varchar(10) CHECK(media_type IS NULL OR media_type IN('image/png','image/jpeg')),
 content bytea CHECK(content IS NULL OR octet_length(content) BETWEEN 8 AND 1048576),
 content_sha256 char(64) CHECK(content_sha256 IS NULL OR content_sha256 ~ '^[0-9a-f]{64}$'),
 byte_size integer CHECK(byte_size IS NULL OR byte_size BETWEEN 8 AND 1048576),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,kind),
 CONSTRAINT facility_images_complete CHECK(
  (media_type IS NULL AND content IS NULL AND content_sha256 IS NULL AND byte_size IS NULL) OR
  (media_type IS NOT NULL AND content IS NOT NULL AND content_sha256 IS NOT NULL AND byte_size=octet_length(content)))
);
CREATE FUNCTION medicuria_operations.protect_facility_images() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'facility images are replaced or removed, never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.version<>OLD.version+1 OR (NEW.cell_id,NEW.facility_id,NEW.kind) IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.kind) THEN
  RAISE EXCEPTION 'facility image version must advance by one' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.content IS NOT NULL AND NEW.content_sha256<>encode(sha256(NEW.content),'hex') THEN
  RAISE EXCEPTION 'facility image digest mismatch' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE FUNCTION medicuria_operations.check_facility_image_digest() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF NEW.version<>1 OR (NEW.content IS NOT NULL AND NEW.content_sha256<>encode(sha256(NEW.content),'hex')) THEN
  RAISE EXCEPTION 'facility image insert must be version 1 with a matching digest' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_images_protect BEFORE UPDATE OR DELETE ON medicuria_operations.facility_images FOR EACH ROW EXECUTE FUNCTION medicuria_operations.protect_facility_images();
CREATE TRIGGER facility_images_no_truncate BEFORE TRUNCATE ON medicuria_operations.facility_images FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.protect_facility_images();
CREATE TRIGGER facility_images_first BEFORE INSERT ON medicuria_operations.facility_images FOR EACH ROW EXECUTE FUNCTION medicuria_operations.check_facility_image_digest();
ALTER TABLE medicuria_operations.facility_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.facility_images FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.facility_images FROM PUBLIC;
CREATE POLICY facility_images_scope ON medicuria_operations.facility_images FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.facility_images TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.protect_facility_images() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.check_facility_image_digest() FROM PUBLIC;
-- The M39 cell write fence covers the new table as well.
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
