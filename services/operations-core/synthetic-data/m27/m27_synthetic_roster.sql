-- SYNTHETIC DATA ONLY. Never run against a database that holds real staff or patients.
-- Stands in for the independent workforce authority (WorkforceAdmission reads medicuria_operations.workforce_grants; the runtime role cannot write it).
-- Run as the migration/admin role, never as medicuria_operations_runtime:
--   PGOPTIONS="-c medicuria.synthetic_only=yes" psql -d <synthetic db> -v ON_ERROR_STOP=1 \
--     -v cell=<uuid> -v facility=<uuid> -v approver=<uuid> -v actor=<uuid> -v perms="m27:read,m27:review" -f m27_synthetic_roster.sql
-- One call grants one synthetic actor a shift-bound set of M27 permissions (grant_revision 1, valid for 45 days so a one-month pilot does not lose its staff grants). Repeat per role:
--   m27:intake | m27:read,m27:identify,m27:store,m27:transfer | m27:read,m27:review | m27:authorize | m27:handover |
--   m27:custody_receive (custody receiver and handover witness) | m27:audit | m27:mortality_reference
DO $$ BEGIN
  IF coalesce(current_setting('medicuria.synthetic_only', true),'') <> 'yes' THEN
    RAISE EXCEPTION 'refused: set medicuria.synthetic_only=yes to confirm this is a synthetic-data database';
  END IF;
END $$;
INSERT INTO medicuria_operations.workforce_grants
  (cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref)
VALUES (:'cell'::uuid,:'facility'::uuid,:'actor'::uuid,1,string_to_array(:'perms',',')::text[],true,
  clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '45 days',clock_timestamp()+interval '46 days',
  :'approver'::uuid,'SYNTHETIC-ROSTER-NOT-REAL')
ON CONFLICT (cell_id,facility_id,actor_id) DO UPDATE SET permissions=EXCLUDED.permissions,active=true,
  shift_from=EXCLUDED.shift_from,shift_until=EXCLUDED.shift_until,valid_until=EXCLUDED.valid_until;
