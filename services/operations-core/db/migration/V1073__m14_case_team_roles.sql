-- MEDICURIA V1073 (M14): case team roles (drawing 13-theatre.html card "Team", form "Name the team": Scrub nurse, Circulating nurse,
-- Assistant; rule "Scrub and circulating are two people."). A TEAM_MEMBER intra-operative event names its role with a code from the M14
-- setting theatre_team_roles (Java checks the list). The database keeps the safety rule: one person cannot be both the scrub nurse and
-- the circulating nurse of the same case (not a setting).
BEGIN;
CREATE FUNCTION medicuria_operations.m14_team_roles_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.event_kind='TEAM_MEMBER' AND NEW.text_value IN('SCRUB_NURSE','CIRCULATING_NURSE') AND EXISTS(
    SELECT 1 FROM medicuria_operations.m14_intraop_events e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.case_id=NEW.case_id
     AND e.event_kind='TEAM_MEMBER' AND e.staff_id=NEW.staff_id AND e.text_value IN('SCRUB_NURSE','CIRCULATING_NURSE') AND e.text_value<>NEW.text_value) THEN
  RAISE EXCEPTION 'm14_scrub_and_circulating_differ';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_team_roles_guard BEFORE INSERT ON medicuria_operations.m14_intraop_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_team_roles_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_team_roles_guard() FROM PUBLIC;
COMMIT;
