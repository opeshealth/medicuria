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
        self.assertEqual(result["encounters"], 595)
        self.assertEqual(result["tables"], 79)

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


if __name__ == "__main__":
    unittest.main(verbosity=2)
