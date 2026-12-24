-- MEDICURIA V1317 (M19): what the hospital's price list says about an item besides its code: its French name, its group and its unit.
-- A real price list has about 1,800 lines: the list is read a page at a time, searched in both languages and filtered by group, so these are
-- kept on the charge code itself. All three are optional (NULL = the hospital has not said): the service then works the group out from the
-- service mapping or the code, exactly as the price page did. A charge code already approved keeps its content (m19_config_guard freezes it).
-- No index: a hospital's list is a few thousand rows, every read is already limited to one cell and facility by the primary key
-- (cell_id, facility_id, code), its prices are joined through fkx_m19_tariff_prices_cell_id_facility_id_charge_code (V504), and a search for
-- words inside a name cannot use a b-tree. Additive only: no row, policy or grant is changed.
BEGIN;
ALTER TABLE medicuria_operations.m19_charge_codes
 ADD COLUMN description_fr varchar(240) CONSTRAINT m19_cc_description_fr CHECK(description_fr IS NULL OR length(btrim(description_fr))>0),
 ADD COLUMN category varchar(16) CONSTRAINT m19_cc_category CHECK(category IS NULL OR category IN('CONSULTATION','LABORATORY','IMAGING','PHARMACY','PROCEDURES','WARD','THEATRE','MATERNITY','OTHER')),
 ADD COLUMN unit varchar(16) CONSTRAINT m19_cc_unit CHECK(unit IS NULL OR unit IN('EACH','PER_DAY','PER_UNIT'));
COMMIT;
