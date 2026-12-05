# MEDICURIA UI/UX and specialty specifications

Start with [CLAUDE_CONTINUE.md](../../../CLAUDE_CONTINUE.md) for the current implementation checkpoint and remaining work. The full files below are committed, not summaries or external attachment links. Clone the repository or use GitHub's Raw/Download button when a large file exceeds the web preview limit.

| Specification | Markdown | JSON |
|---|---|---|
| Master UI/UX design v2.4 | [Read](package/specifications/MEDICURIA_FABLE_Master_UIUX_Design_v2.4.md) | [Read](package/specifications/MEDICURIA_FABLE_Master_UIUX_Design_v2.4.json) |
| M17 specialty framework v1.0 | [Read](package/specifications/MEDICURIA_M17_Specialty_Framework_v1.0.md) | [Read](package/MEDICURIA_M17_Specialty_Framework_v1.0.json) |
| Preserved master UI/UX v2.2 baseline | [Read](baseline-v2.2/MEDICURIA_FABLE_Master_UIUX_Design_v2.2.md) | [Read](baseline-v2.2/MEDICURIA_FABLE_Master_UIUX_Design_v2.2.json) |

Additional source material:

- [Specialty field-readiness inventory](package/specifications/MEDICURIA_M17_E1c1_Field_Readiness.json).
- [UI/UX traceability audit](package/specifications/MEDICURIA_UIUX_Traceability_Audit_v2.2.md) and [traceability evidence](package/specifications/MEDICURIA_UIUX_Traceability_Evidence_v2.2.json).
- [Hospital-scope audit](package/specifications/MEDICURIA_WP14_Hospital_Scope_Audit.md) and [scope register](package/specifications/MEDICURIA_WP14_Hospital_Scope_Register.json).
- [All extracted package files](package/), including visual references, original evidence, integration runners and historical provenance.
- [Original complete handoff ZIP, version 2](archive/MEDICURIA_FABLE_COMPLETE_HANDOFF.zip).
- [Source provenance, byte sizes and SHA-256 hashes](SOURCE-MANIFEST.json).

## Version and evidence boundaries

The original ZIP and all specification documents are preserved byte-for-byte. The extracted WP02 HTML preview has a security correction: dynamic action, navigation and screen identifiers are HTML-escaped. Its original bytes remain in the ZIP. The original checksum manifest is retained under `package/provenance/original-bundle-sha256-manifest.json`; the extracted manifest records the corrected preview. See [the security correction and browser evidence](PREVIEW-SECURITY.md). The v2.4 package incorporates the specialty extension; the preserved v2.2 baseline documents the presentation authority used in the implementation. Neither publication nor a newer design file supplies clinical authorization, approved medical definitions or commissioned owner APIs.

The archive contains an older Fable start guide and E1abc2 patch. Their source pins, planned tests and blocked-run evidence are historical. The patch's engineering work is already integrated into main; do not apply it again. Read the current reports linked from `CLAUDE_CONTINUE.md` before deciding what is unfinished.

To verify the original package manifest without executing its runners:

```bash
cd docs/specifications/medicuria-2026-12-05/package
python3 verify_bundle.py
```

`SOURCE-MANIFEST.json` also records the original archive and preserved v2.2 files. The upload check verified the archive CRC, every original manifest entry against the ZIP, the updated extracted manifest, and the syntax of all imported JSON files. This is document integrity verification, not execution of the historical integration scripts or validation of the clinical content.
