# How to work here

The short version for people and agents. The full rules are in [AGENTS.md](../../AGENTS.md); they win over this page.

## One of each

| One | Where |
|---|---|
| Folder | `D:\Medicuria`, on the branch `main`. No copies, no extra worktrees |
| Writer at a time | Helpers work inside the task of the main session, each on their own files |
| Goal, order of work and timeline | [The goal](../GOAL.md). Do not start a second list, plan or handover |
| State of each feature | [The tracker](TRACKER.md), made by `tools/tracker.py` from `registers/tracker.d/` ([how it works](../../registers/tracker.d/README.md)). Levels are worked out, never typed |
| Specification | This folder, from [START-HERE.md](START-HERE.md) |

## The order of a piece of work

1. **Pull**, and find the feature in the tracker: `python tools/tracker.py next` lists what is left, in the order the hospital needs it.
2. **Look first.** Search the code, then the demo. Extend what exists.
3. **Change a small piece**, in the order given in [how to change](10-how-to-change.md).
4. **Test it** with `python tools/check.py` ([quality](06-quality-and-release.md)). For a page: signed in as the job that uses it, in English and French, wide and narrow.
5. **Correct what describes it** in the same pull request: the feature in `registers/tracker.d/`, the module page, and the workflow page when staff work differently.
6. **Pull request and merge** the same day, when the checks pass. The checks on GitHub do not run at present: run them [on your own computer](../quality/LOCAL_CI.md) and write the result in the pull request.
7. **Demo, then live**, with a backup first ([operations](09-operations.md)). Check sign-in after each.
8. **Record the proof** in the tracker, run `python tools/tracker.py write`, and correct [not built, not proven](12-not-built-not-proven.md). Say what is proven and what is not.
9. **Clean up:** no loose change, open pull request, temporary file or left-over image.

## Helpers (sub-agents)

- Each has its own files. No two touch the same file.
- They do not build, run Docker, commit, push, deploy or delete. The main session does.
- They check a claim in the code before they write it.

## Choices

- Something that may differ between hospitals becomes a **setting** with a default that lets work go on ([configuration](04-configuration.md)). It is no reason to stop.
- Ask the owner before: money, messages to people outside, deleting a hospital's data, removing a check that protects patients, changing how a page of the owner looks.
- Never remove a screen, form, report or printout while tidying up.

## This repository is public

No password, key, server address, patient data or private data of staff. Do not describe an open security weakness, or how the live system is set up at the moment: tell the owner directly.
