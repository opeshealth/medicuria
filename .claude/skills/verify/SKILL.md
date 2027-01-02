---
name: verify
description: Prove that a piece of Medicuria work is ready, and record the proof in the tracker. Use before saying finished, fixed, ready or tested, before every pull request and after every release.
argument-hint: [feature id or nothing for everything that changed]
---
Verify: $ARGUMENTS

Report what you saw, never what should be true. A step that did not run is said to be not run.

1. `python tools/check.py` (add `--list` to see what it will run). Every line must say passed.
2. Tests with a real database for a changed service: commit, then `python tools/local_ci.py --only <workflow>`. A skipped test proves nothing.
3. Read your own diff as a stranger would: something removed that worked? an old version left beside the new one? a rule that became looser? a figure silently cut, an error shown as an empty list, a hospital choice written in the code?
4. Use it by hand on the demo in the built-in browser, signed in as the job that does the work: do it, reload, do the same request again (no double), once in English and once in French, and once with a wrong job (refused, and the page says so). Look at the paper if it prints.
5. Record it in `registers/tracker.d/<module>.json`, with the commit that was really tested: `tested` after steps 1 and 2, `seen` after step 4. Never write `accepted`: only the hospital gives it. Take solved lines out of `left` and write down what you found open.
6. `python tools/tracker.py write`, and correct the module page.

**What counts**
- **Complete**: level ACCEPTED, nothing less. A member of staff did it alone.
- **Ready for staff**: level SEEN, on live.
- **Bug**: it does something other than its `accept` line or its page says. Repair it with a test that failed before.
- **Gap**: a step a person needs is not there, or is there and not connected. It goes in `left`.
- **Broken journey**: every page works, and the patient, sample, medicine, paper or money still does not reach the next person. Test from the first desk to the last.
- **Stops the work**: wrong patient, wrong dose, wrong result, lost record, wrong money, somebody sees what they may not, or a desk of the first days stands still. Before everything else.

Finish with: what works now for the user, what was checked with its result, what is not proven.
