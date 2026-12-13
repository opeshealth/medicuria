-- MEDICURIA V506 - M03 check-in points: the block and floor of a consultation point, beside its door (V490), so the A4 poster, the door card,
-- the waiting-room display and the patient's phone can say where to go ("Block B, Floor 2, Door 3B"). Owner request 13 December 2026.
-- Typed by the administrator like the door; empty until set, nothing is assumed. Additive and authority-free; the grant is in R506.
-- Rollback: ALTER TABLE consultation_points DROP COLUMN block_label, DROP COLUMN floor_label;
ALTER TABLE consultation_points
 ADD COLUMN block_label text
  CHECK (block_label IS NULL OR (length(btrim(block_label)) BETWEEN 1 AND 24 AND block_label = btrim(block_label) AND block_label !~ '[[:cntrl:]<>]')),
 ADD COLUMN floor_label text
  CHECK (floor_label IS NULL OR (length(btrim(floor_label)) BETWEEN 1 AND 24 AND floor_label = btrim(floor_label) AND floor_label !~ '[[:cntrl:]<>]'));
