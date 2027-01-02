# Running the CI jobs on your own computer

**The workflows on GitHub do not run at present, so this is the way to run them.** Start with `python tools/check.py`: it runs the quick checks that your change needs. Use this page for the tests with a real database. `tools/local_ci.py` reads `.github/workflows/*.yml` from the commit under test and runs those same jobs, so there is no second list of tests to maintain.

You need Docker Desktop (running), Git and Python 3. Nothing else is installed on the computer. The first run downloads a few GB.

```powershell
python tools/local_ci.py
```

| Command | What it does |
| --- | --- |
| `python tools/local_ci.py --list` | Show which jobs would run. Starts nothing; needs the Python package `pyyaml` |
| `python tools/local_ci.py --ref <branch or commit>` | Test another commit |
| `python tools/local_ci.py --only m11-laboratory-gated-ci` | Run a named workflow. Repeatable; `*` works |
| `python tools/local_ci.py --clean` | Free the disk space used by the cache |

The report and one log per job are written to `.local-ci/<date>-<commit>/`, which Git ignores.

## Reading the result

- **PASSED**: every step of the job succeeded.
- **FAILED**: a step failed. Open the job's log and find `LOCAL-CI: step failed`.
- **FAILED (allowed)**: the workflow itself marks the job as allowed to fail.
- **NOT RUN**: the job needs something this tool does not reproduce, such as Java 27, Go, Windows or a complex matrix. It is not a pass, and the command exits with 3.

## Limits

- Only committed files are tested, at the branch commit itself. GitHub tests the branch merged with its base.
- The container is Debian with Python 3.13, not GitHub's Ubuntu image. Preinstalled software such as Google Chrome may be missing, so a failure can come from the environment. Read the log before changing code.
- Job timeouts are three times the workflow value, because a personal computer is slower.
- Uploaded artifacts are not kept.
- A local report is made by the author of the change. It replaces no independent review and no clinical approval.

## Safety

Jobs run in a separate Docker engine inside a privileged container. They publish no ports on the computer, receive no credentials and do not see its other containers, including the synthetic demo. The repository's `.git` folder is mounted read-only. A privileged container is not a security boundary, so run this only on code you would be willing to run yourself.
