# How a feature is tracked

One file per module, named like its page in `docs/spec/05-modules/`. `python tools/tracker.py verify` checks it against the code; `write` makes [the tracker page](../../docs/spec/TRACKER.md). This folder is public: no names, no server addresses, nothing about what the hospital lacks.

```json
{
  "title": "Laboratory",
  "needed": "second",
  "features": [
    {
      "id": "laboratory-enter-result",
      "name": "Enter the result of a sample",
      "who": "Laboratory scientist",
      "accept": "A scientist enters one real result alone; a second person finds it waiting for validation",
      "pages": ["/workforce/laboratory/result-entry"],
      "files": ["apps/web/components/lab/ResultEntry.tsx", "services/clinical-core/src/main/java/org/medicuria/laboratory/LabResultService.java"],
      "tests": ["tests/lab_result_entry.test.mjs", "services/clinical-core/src/test/java/org/medicuria/laboratory/LabResultPgTest.java"],
      "left": []
    }
  ]
}
```

- **A feature is one thing a person does**, in words they would use. Not a screen, a table or a class. Usually 5 to 15 for a module.
- `needed`: `first days` (reception, cashier, triage, doctor, and what they cannot work without), `second` (laboratory), `third` (pharmacy), `first weeks`, `later`.
- `accept`: what a member of staff must manage alone for it to count as done. One sentence that can be answered with yes or no.
- `pages`: real addresses. Every staff page belongs to a feature.
- `files`: the few files that carry it (page component, service class, migration when it holds the rule). A whole folder is allowed when the feature owns it. Not shared helpers: a change in them would take the proof of everything back.
- `tests`: automatic tests that would fail if the feature broke.
- `left`: what a user still cannot do or must work around, in plain words, one line each. Checked in the code, not copied from a page. Empty when nothing is left.

The proofs are added later, by the person who did the check, never in advance:

- `"tested": {"commit": "<sha>", "day": "2027-01-02"}`: the named tests passed on that commit.
- `"seen": {"commit", "day", "by": "developer", "languages": ["en", "fr"]}`: used by hand in a browser, with save and reload, and a wrong job refused.
- `"accepted": {"commit", "day", "job": "Laboratory scientist"}`: only when the hospital says so. An agent never writes this by itself.

When a file of a feature changes after the proof, the level falls back until it is proven again. A feature never leaves this folder: if the owner decides to drop it, it gets `"removed": {"day", "decision"}`. If new code takes its place, the feature stays and `files` points to the new code, and the old code goes in the same change.
