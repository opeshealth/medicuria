-- M19 V1280: the VAT of a supplier bill (drawing 1, Expenses > New bill: "19.25%", "Exempt", "Custom").
-- The hospital's VAT rate (M19 setting expense_vat_rate_bp, ships 1925 = Cameroon 19.25 %) and whether a bill may carry its own VAT (setting
-- expense_allow_custom_vat, ships on) are read by ExpenseService and stamped on the bill, and PostgreSQL checks the stored amounts against
-- the stamp, so a wrong tax amount cannot be stored whatever the caller sends. The columns are not in the changeable list of m19_expense_guard
-- (V512), so they are frozen with the bill. Bills recorded before this migration keep NULL: no VAT rule is claimed for them.
BEGIN;
ALTER TABLE medicuria_operations.m19_expenses
 ADD COLUMN vat_mode varchar(8) CHECK(vat_mode IN('STANDARD','EXEMPT','CUSTOM')),
 ADD COLUMN vat_rate_bp integer CHECK(vat_rate_bp BETWEEN 0 AND 10000),
 ADD COLUMN custom_vat_allowed boolean;
ALTER TABLE medicuria_operations.m19_expenses ADD CONSTRAINT m19_expense_vat CHECK(
 CASE
  WHEN vat_mode IS NULL THEN vat_rate_bp IS NULL AND custom_vat_allowed IS NULL
  WHEN custom_vat_allowed IS NULL THEN false
  WHEN vat_mode='EXEMPT' THEN tax_minor=0 AND vat_rate_bp IS NULL
  WHEN vat_mode='STANDARD' THEN vat_rate_bp IS NOT NULL AND tax_minor=(net_minor*vat_rate_bp+5000)/10000
  -- CUSTOM: allowed by the hospital when it was recorded; either its own rate, or the amount printed on the supplier's bill (no rate)
  ELSE custom_vat_allowed AND (vat_rate_bp IS NULL OR tax_minor=(net_minor*vat_rate_bp+5000)/10000)
 END);

-- The three settings of this page hold only the values the service understands; PostgreSQL refuses anything else, as the Java SettingSpec does.
CREATE FUNCTION medicuria_operations.m19_expense_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE v text;
BEGIN
 IF NEW.module_id<>'M19' OR NEW.setting_key NOT IN('expense_vat_rate_bp','expense_allow_custom_vat','expense_cashier_can_list') THEN RETURN NEW; END IF;
 v:=NEW.value #>> '{}';
 IF NEW.setting_key='expense_cashier_can_list' THEN
  IF jsonb_typeof(NEW.value)<>'string' OR v NOT IN('ALL','OWN','NONE') THEN RAISE EXCEPTION 'expense_cashier_can_list is ALL, OWN or NONE' USING ERRCODE='23514'; END IF;
 ELSIF jsonb_typeof(NEW.value)<>'number' OR v !~ '^[0-9]{1,5}$' OR v::integer>(CASE NEW.setting_key WHEN 'expense_vat_rate_bp' THEN 10000 ELSE 1 END) THEN
  RAISE EXCEPTION '% is out of range',NEW.setting_key USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_expense_settings_guard() FROM PUBLIC;
CREATE TRIGGER m19_expense_settings_guard BEFORE INSERT OR UPDATE ON medicuria_operations.facility_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_expense_settings_guard();
COMMIT;
