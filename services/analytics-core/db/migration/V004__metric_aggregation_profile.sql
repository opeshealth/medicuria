-- Stamp published rows with the definition and suppression threshold that produced them.
ALTER TABLE medicuria_analytics.metric_values ADD COLUMN aggregation_profile text;

DO $profiles$
BEGIN
 PERFORM set_config('row_security','off',true);
 UPDATE medicuria_analytics.metric_values v
 SET aggregation_profile=trim(d.definition_hash)||':'||d.min_cell
 FROM medicuria_analytics.metric_definitions d
 WHERE v.cell_id=d.cell_id AND v.facility_id=d.facility_id AND v.metric_id=d.id;
END
$profiles$;

ALTER TABLE medicuria_analytics.metric_values ALTER COLUMN aggregation_profile SET NOT NULL;

CREATE FUNCTION medicuria_analytics.stamp_aggregation_profile() RETURNS trigger
 LANGUAGE plpgsql AS $profile$
BEGIN
 SELECT trim(d.definition_hash)||':'||d.min_cell
 INTO STRICT NEW.aggregation_profile
 FROM medicuria_analytics.metric_definitions d
 WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.id=NEW.metric_id;
 RETURN NEW;
END
$profile$;

CREATE TRIGGER metric_values_profile
 BEFORE INSERT OR UPDATE OF cell_id,facility_id,metric_id,aggregation_profile ON medicuria_analytics.metric_values
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.stamp_aggregation_profile();
