-- Use a privileged migration role. With row_security=off an insufficient role
-- fails the migration instead of silently skipping rows under FORCE RLS.
DO $scrub$
BEGIN
 PERFORM set_config('row_security','off',true);
 UPDATE medicuria_analytics.command_idempotency c
 SET response = jsonb_build_object('sha256',c.response->'sha256')
 WHERE jsonb_exists(c.response,'content')
   AND EXISTS (
    SELECT 1 FROM medicuria_analytics.audit_events a
    WHERE a.cell_id=c.cell_id AND a.facility_id=c.facility_id
      AND a.actor_id=c.actor_id AND a.command_id=c.command_id
      AND a.aggregate_type='EXPORT' AND a.action='DOWNLOAD'
   );

 -- Retire pre-snapshot artifacts that embedded counts for a suppressed cell.
 -- Preserve the approved checksum, watermark and audit records.
 UPDATE medicuria_analytics.exports e
 SET status='EXPIRED',artifact=NULL,artifact_bytes=NULL,version=e.version+1
 FROM medicuria_analytics.report_runs r
 WHERE e.cell_id=r.cell_id AND e.facility_id=r.facility_id AND e.run_id=r.id
   AND e.status='READY' AND r.input_snapshot IS NULL
   AND jsonb_path_exists(r.result,
    '$.sections[*].rows[*] ? (@.state == "SUPPRESSED" && (@.cohortSize != null || @.unknownCount != null || @.sourceWatermark != null))');
END
$scrub$;
