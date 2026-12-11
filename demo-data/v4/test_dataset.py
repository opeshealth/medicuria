#!/usr/bin/env python3
"""Meaningful dataset integrity/regression tests, including rejected corrupt fixtures."""
import copy
import unittest
from generate import generate, canonical
from validate import validate


class DatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.package = generate()

    def rejected(self, change):
        broken = copy.deepcopy(self.package)
        change(broken["records"])
        with self.assertRaises((ValueError, KeyError)):
            validate(broken)

    def test_counts_and_relationships(self):
        result = validate(self.package)
        self.assertGreaterEqual(result["encounters"], 745)
        self.assertEqual(result["tables"], 92)

    def test_reproducibility(self):
        self.assertEqual(canonical(self.package), canonical(generate()))

    def test_rebase_preserves_identity_and_moves_clocks(self):
        later = generate("2027-01-15")
        self.assertEqual([p["id"] for p in later["records"]["patients"]], [p["id"] for p in self.package["records"]["patients"]])
        self.assertNotEqual(later["manifest"]["snapshot_at"], self.package["manifest"]["snapshot_at"])
        validate(later)

    def test_alternate_seed(self):
        altered = generate(seed=712)
        validate(altered)
        self.assertNotEqual(altered["records"]["patients"][0]["name"], self.package["records"]["patients"][0]["name"])

    def test_orphan_order_rejected(self):
        self.rejected(lambda d: d["lab_orders"][0].update(encounter_id="00000000-0000-0000-0000-000000000000"))

    def test_double_bed_rejected(self):
        def mutate(d):
            active = [x for x in d["bed_assignments"] if x["ended_at"] is None]
            first = active[0]
            second = next(x for x in active[1:] if next(a["department_id"] for a in d["admissions"] if a["id"] == x["admission_id"]) ==
                          next(a["department_id"] for a in d["admissions"] if a["id"] == first["admission_id"]))
            second["bed_id"] = first["bed_id"]
        self.rejected(mutate)

    def test_invoice_math_rejected(self):
        self.rejected(lambda d: d["invoices"][0].update(total_fcfa=1))

    def test_fractional_fcfa_rejected(self):
        self.rejected(lambda d: d["payments"][0].update(amount_fcfa=12.5))

    def test_overdispensing_rejected(self):
        self.rejected(lambda d: d["dispensations"][0].update(quantity=999))

    def test_lab_self_verification_rejected(self):
        self.rejected(lambda d: d["lab_results"][0].update(verifier_id=d["lab_results"][0]["author_id"]))

    def test_result_before_collection_rejected(self):
        self.rejected(lambda d: d["lab_results"][0].update(resulted_at="2000-01-01T00:00:00+01:00"))

    def test_wrong_patient_followup_rejected(self):
        def mutate(d):
            e = next(e for e in d["encounters"] if e["previous_encounter_id"])
            e["previous_encounter_id"] = next(x["id"] for x in d["encounters"] if x["patient_id"] != e["patient_id"])
        self.rejected(mutate)

    def test_false_no_allergy_rejected(self):
        self.rejected(lambda d: next(p for p in d["patients"] if p["allergy_status"] == "known_allergies").update(allergy_status="no_known_allergies"))

    def test_live_contact_rejected(self):
        self.rejected(lambda d: d["patients"][0].update(phone="+237699123456"))

    def test_outbound_enabled_rejected(self):
        self.rejected(lambda d: d["notifications"][0].update(outbound_enabled=True))

    def test_stock_discrepancy_rejected(self):
        self.rejected(lambda d: d["stock_batches"][0].update(quantity_on_hand=888))

    def test_wrong_newborn_rejected(self):
        self.rejected(lambda d: d["maternity_episodes"][0].update(newborn_patient_id=d["patients"][0]["id"]))

    def test_mortuary_before_death_rejected(self):
        self.rejected(lambda d: d["mortuary_cases"][0].update(received_at="2000-01-01T00:00:00+01:00"))

    def test_missing_patient_facing_department_rejected(self):
        def mutate(d):
            target = next(x["id"] for x in d["departments"] if x["name"] == "Fertility Clinic")
            for e in d["encounters"]:
                if e["department_id"] == target:
                    e["department_id"] = d["departments"][0]["id"]
        self.rejected(mutate)

    def test_all_declared_statuses_exercised(self):
        from schema import TABLES
        for table, columns in TABLES.items():
            spec = columns.get("status", "")
            if spec.startswith("text:"):
                self.assertEqual(set(spec[5:].split(",")), {r["status"] for r in self.package["records"][table]}, table)

    def test_wrong_correction_patient_rejected(self):
        def mutate(d):
            r = next(r for r in d["lab_results"] if r["status"] == "corrected")
            r["previous_result_id"] = next(x["id"] for x in d["lab_results"] if x["lab_order_id"] != r["lab_order_id"])
        self.rejected(mutate)

    def test_premature_lab_release_rejected(self):
        self.rejected(lambda d: next(r for r in d["lab_results"] if r["status"] == "preliminary").update(released_at="2026-12-05T15:00:00+01:00"))

    def test_fake_transfer_rejected(self):
        self.rejected(lambda d: next(r for r in d["transfers"] if r["status"] == "completed").update(to_department_id=d["departments"][0]["id"]))

    def test_return_before_dispense_rejected(self):
        self.rejected(lambda d: next(r for r in d["dispensations"] if r["status"] == "returned").update(dispensed_at="2000-01-01T00:00:00+01:00"))

    def test_held_prescription_cannot_be_dispensed(self):
        self.rejected(lambda d: next(r for r in d["prescriptions"] if r["status"] == "dispensed").update(status="held"))

    def test_unpaid_patient_not_cleared(self):
        self.rejected(lambda d: next(r for r in d["registration_clearances"] if r["status"] == "awaiting_payment").update(status="cleared"))

    def test_no_routine_emergency_bypass(self):
        self.rejected(lambda d: next(r for r in d["registration_clearances"] if r["status"] == "cleared").update(status="emergency_bypass", invoice_id=None))

    def test_delivery_before_admission_rejected(self):
        self.rejected(lambda d: next(r for r in d["maternity_episodes"] if r["delivery_at"]).update(delivery_at="2000-01-01T00:00:00+01:00"))

    def test_wrong_medication_stock_rejected(self):
        self.rejected(lambda d: d["medication_inventory"][0].update(stock_item_id=d["medication_inventory"][1]["stock_item_id"]))

    def test_stock_move_missing_rejected(self):
        self.rejected(lambda d: d["dispensation_stock_moves"].pop())

    def test_unseen_appointment_completion_rejected(self):
        def mutate(d):
            e=next(e for e in d['encounters'] if e['status']=='left_without_seen')
            next(a for a in d['appointments'] if a['id']==e['appointment_id'])['status']='completed'
        self.rejected(mutate)

    def test_wrong_bed_days_rejected(self):
        def mutate(d):
            line=next(l for l in d['invoice_lines'] if l['description'].startswith('Bed days'))
            line['quantity']*=2
            line['unit_price_fcfa']//=2
        self.rejected(mutate)

    def test_specialty_field_missing_rejected(self):
        self.rejected(lambda d:d['specialty_observations'].pop())

    def test_specialty_wrong_encounter_rejected(self):
        self.rejected(lambda d:d['specialty_assessments'][0].update(encounter_id=d['encounters'][-1]['id']))

    def test_prescription_duration_rejected(self):
        self.rejected(lambda d:d['prescription_items'][0].update(duration_days=0))

    def test_wrong_prescription_route_rejected(self):
        self.rejected(lambda d:d['prescription_items'][0].update(route='wrong_test_route'))

    def test_wrong_purchase_receipt_rejected(self):
        self.rejected(lambda d:d['goods_receipts'][0].update(quantity_accepted=999))

    def test_supplier_payment_balance_rejected(self):
        self.rejected(lambda d:d['supplier_invoices'][0].update(balance_fcfa=0))

    def test_supplier_invoice_three_way_match_rejected(self):
        self.rejected(lambda d:d['supplier_invoice_lines'][0].update(quantity=999))

    def test_payroll_components_rejected(self):
        self.rejected(lambda d:d['payroll_components'][0].update(amount_fcfa=1))

    def test_unpaid_salary_cannot_be_paid(self):
        self.rejected(lambda d:next(p for p in d['payroll'] if p['status']=='reviewed').update(status='paid'))

    def test_unbalanced_payroll_journal_rejected(self):
        self.rejected(lambda d:d['payroll_ledger'][0].update(debit_fcfa=1))


if __name__ == "__main__":
    unittest.main(verbosity=2)
