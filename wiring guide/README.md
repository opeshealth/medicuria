# SYNQORIA — Wiring Guide

This folder contains the **v2.0 Wiring and Functional Completion Standard** and its supporting tools for wiring all 40 modules and 261 screens before formal certification.

- [Wiring and Functional Completion Standard v2.0](SYNQORIA_WIRING_AND_FUNCTIONAL_COMPLETION_STANDARD_v2.0.md)
- [Source/evidence wiring checker](tools/synqoria_wiring_gate.py)
- [M01 evidence manifest template](manifests/M01.template.json)

From the repository root (in a disposable synthetic environment):

```bash
python3 "wiring guide/tools/synqoria_wiring_gate.py" scaffold --module M01 --out "wiring guide/manifests/M01.json"
python3 "wiring guide/tools/synqoria_wiring_gate.py" check --module M01 --manifest "wiring guide/manifests/M01.json"
```

The checker inspects source/evidence; it does **not** prove live functionality or certify clinical safety. Build-first authorization does not waive security controls or exact-head CI. Use only synthetic data until later independent deployment approval.

**Branch:** `docs/p03-wiring-functional-completion-v2-20261110`; **PR:** #429. Do not claim merged until GitHub reports a verified merge.
