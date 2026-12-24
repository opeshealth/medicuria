-- M24 V1553 (additive): a leave request keeps the reason and who covers, so the person who decides sees them. Empty for every earlier request.
BEGIN;
ALTER TABLE medicuria_hr.leave_requests
 ADD COLUMN reason varchar(300) CHECK(reason IS NULL OR length(btrim(reason))>0),
 ADD COLUMN cover_staff_id uuid,
 ADD CONSTRAINT leave_cover FOREIGN KEY(cell_id,facility_id,cover_staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 ADD CONSTRAINT leave_cover_is_another_person CHECK(cover_staff_id IS NULL OR cover_staff_id<>staff_id);
CREATE INDEX leave_requests_cover ON medicuria_hr.leave_requests(cell_id,facility_id,cover_staff_id) WHERE cover_staff_id IS NOT NULL;
COMMIT;
