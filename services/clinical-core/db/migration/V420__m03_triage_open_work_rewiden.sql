-- MEDICURIA V420 - M03: assessed, prioritised and assigned cases are open work again (a triaged patient must stay on the lists until handed over).
-- V219 let the list reads settle such cases to open_work=false. The stage is inside the encrypted snapshot, so every row is marked open again and the
-- next list read settles the finished ones. A type rewrite changes no clinical content, needs no row-level access and keeps the column grant of R035.
ALTER TABLE medicuria_triage_secure_cases_quarantine ALTER COLUMN open_work TYPE boolean USING true;
