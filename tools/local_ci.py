#!/usr/bin/env python3
"""Run this repository's own GitHub workflow jobs on this computer, for one exact commit. Needs Docker, Git and Python only.

  python tools/local_ci.py                    jobs GitHub would select for a pull request from HEAD to origin/main
  python tools/local_ci.py --ref <commit>     the same for another commit or branch
  python tools/local_ci.py --only 'm11-*'     named workflows instead (repeatable; file name without .yml)
  python tools/local_ci.py --list             show the selection and stop (no Docker; needs the Python package pyyaml)
  python tools/local_ci.py --clean            remove the cached images, packages and volumes

Read docs/quality/LOCAL_CI.md first. A job this tool cannot reproduce is reported NOT RUN, never passed.
Exit code: 0 all selected jobs passed, 1 a job failed, 3 nothing failed but at least one job was NOT RUN.
"""
import argparse
import datetime
import fnmatch
import io
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tarfile
import time
from pathlib import Path

NAME = "medicuria-local-ci"
IMAGE = NAME + ":1"
ENGINE, JOB = NAME + "-engine", NAME + "-job"
VOLUMES = {NAME + "-work": "/work", NAME + "-docker": "/var/lib/docker", NAME + "-cache": "/root"}
DOCKERFILE = """
FROM python:3.13-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends sudo jq zip unzip postgresql-client shellcheck ripgrep \\
 && rm -rf /var/lib/apt/lists/* && pip install --no-cache-dir pyyaml==6.0.2
COPY --from=eclipse-temurin:25-jdk /opt/java/openjdk /opt/tools/java/25
COPY --from=maven:3.9-eclipse-temurin-25 /usr/share/maven /opt/tools/maven
COPY --from=node:22-bookworm-slim /usr/local /opt/tools/node/22
COPY --from=node:24-bookworm-slim /usr/local /opt/tools/node/24
COPY --from=node:26-bookworm-slim /usr/local /opt/tools/node/26
COPY --from=docker:29-cli /usr/local/bin/docker /usr/local/bin/docker
"""


# ---------- shared: choosing what GitHub would run ----------
def path_matches(pattern, path):
    out, i = "", 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out, i = out + "(?:.*/)?", i + 3
        elif pattern.startswith("**", i):
            out, i = out + ".*", i + 2
        elif pattern[i] == "*":
            out, i = out + "[^/]*", i + 1
        else:
            out, i = out + re.escape(pattern[i]), i + 1
    return re.fullmatch(out, path) is not None


def any_path(patterns, files):
    for name in files:
        hit = False
        for p in patterns:
            if path_matches(p.lstrip("!"), name):
                hit = not p.startswith("!")
        if hit:
            return True
    return False


def selected_for_pr(workflow, changed, base_branch="main"):
    on = workflow.get("on", workflow.get(True))  # YAML 1.1 reads the bare key `on` as true
    if isinstance(on, str):
        return on == "pull_request"
    if isinstance(on, list):
        return "pull_request" in on
    if not on or "pull_request" not in on:
        return False
    rule = on["pull_request"] or {}
    if rule.get("branches") and not any(path_matches(b, base_branch) for b in rule["branches"]):
        return False
    if rule.get("paths-ignore"):
        return any(not any(path_matches(p, f) for p in rule["paths-ignore"]) for f in changed)
    return not rule.get("paths") or any_path(rule["paths"], changed)


class Unsupported(Exception):
    """The job needs something this tool does not reproduce."""


def expand(text, ctx):
    def one(match):
        key = match.group(1).strip()
        if key not in ctx:
            raise Unsupported("expression " + key)
        return str(ctx[key])
    return re.sub(r"\$\{\{(.*?)\}\}", one, str(text), flags=re.S)


def condition(expr, failed, ctx):
    """Evaluate the small set of `if:` forms the workflows use; refuse anything else."""
    e = "" if expr is None else str(expr).strip()
    e = re.sub(r"^\$\{\{(.*)\}\}$", r"\1", e).strip()
    if e in ("", "success()"):
        return not failed
    if e == "always()":
        return True
    if e == "failure()":
        return failed
    parts = e.split("&&")
    if parts[0].strip() == "!cancelled()":  # a local run is never cancelled, so an earlier failure does not skip this step
        parts, failed = parts[1:], False
    results = []
    for part in parts:
        m = re.fullmatch(r"\s*([\w.]+)\s*(==|!=)\s*'([^']*)'\s*", part)
        if not m or m.group(1) not in ctx:
            raise Unsupported("condition " + e)
        results.append((str(ctx[m.group(1)]) == m.group(3)) == (m.group(2) == "=="))
    return all(results) and not failed


def matrix_rows(job):
    matrix = (job.get("strategy") or {}).get("matrix")
    if not matrix:
        return [{}]
    if len(matrix) != 1 or not all(isinstance(v, list) for v in matrix.values()):
        raise Unsupported("matrix form")
    (key, values), = matrix.items()
    return [{"matrix." + key: v} for v in values]


# ---------- inside the job container ----------
def tool_path(kind, version):
    major = str(version).split(".")[0]
    home = Path("/opt/tools") / kind / major
    if not home.is_dir() or "." in str(version):
        raise Unsupported(f"{kind} {version}")
    return home


def run_step(command, env, cwd, log, seconds):
    process = subprocess.Popen(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", command], env=env, cwd=cwd,
                               stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        return process.wait(timeout=max(1, seconds))
    except subprocess.TimeoutExpired:
        os.killpg(process.pid, signal.SIGKILL)
        process.wait()
        log.write(b"\nLOCAL-CI: job timeout reached\n")
        return 124


def start_services(services, env, log):
    for name, svc in services.items():
        args = ["docker", "run", "-d", "--name", "svc-" + name]
        for k, v in (svc.get("env") or {}).items():
            args += ["-e", f"{k}={v}"]
        for p in svc.get("ports") or []:
            args += ["-p", str(p)]
        args += shlex.split(svc.get("options") or "") + [svc["image"]]
        subprocess.run(args, env=env, stdout=log, stderr=log, check=True)
        for _ in range(90):
            state = subprocess.run(["docker", "inspect", "-f", "{{if .State.Health}}{{.State.Health.Status}}{{else}}healthy{{end}}",
                                    "svc-" + name], env=env, capture_output=True, text=True).stdout.strip()
            if state == "healthy":
                break
            time.sleep(1)
        else:
            raise RuntimeError("service not healthy: " + name)


def plan_step(step, ctx):
    """Resolve everything that can be unsupported before any step of the job runs."""
    if "uses" in step:
        action, w = step["uses"].split("@")[0], step.get("with") or {}
        if action == "actions/checkout":
            if set(w) - {"fetch-depth", "persist-credentials"}:
                raise Unsupported("checkout options")
        elif action == "actions/setup-java":
            tool_path("java", expand(w["java-version"], ctx))
        elif action == "actions/setup-node":
            tool_path("node", w["node-version"])
        elif action == "actions/setup-python":
            if str(w.get("python-version")) != "3.13":
                raise Unsupported("python " + str(w.get("python-version")))
        elif action != "actions/upload-artifact":
            raise Unsupported("action " + action)
    else:
        if step.get("shell") not in (None, "bash"):
            raise Unsupported("shell " + step["shell"])
        expand(step["run"], ctx)
    expand(step.get("working-directory", "."), ctx)
    for v in (step.get("env") or {}).values():
        expand(v, ctx)
    condition(step.get("if"), False, ctx)


# Runs one workflow job as a fresh hosted runner would: no containers or volumes left from the job before. What it cannot do is refused.
def run_job(workflow, job, extra, base, log_path):
    work = Path("/work/repo")
    temp = Path("/work/_temp")
    sha = subprocess.run(["git", "--git-dir=/work/src.git", "rev-parse", "ci"], capture_output=True, text=True, check=True).stdout.strip()
    ctx = {"github.workspace": work, "runner.temp": temp, "github.sha": sha, "github.ref": "refs/pull/0/merge", "github.event_name": "pull_request",
           "github.event.pull_request.base.sha": base, "github.workflow": workflow.get("name", ""), "runner.os": "Linux", **extra}
    if not condition(job.get("if"), False, ctx):
        return "SKIPPED", "not selected by its own condition"
    if str(expand(job.get("runs-on"), ctx)) not in ("ubuntu-latest", "ubuntu-24.04"):
        raise Unsupported("runner " + expand(job["runs-on"], ctx))
    if job.get("container") or job.get("needs") or job.get("uses"):
        raise Unsupported("job container, needs or reusable workflow")
    outcomes = {f"steps.{step['id']}.outcome": "success" for step in job["steps"] if "id" in step}
    for step in job["steps"]:
        plan_step(step, {**ctx, **outcomes})
    ctx.update(dict.fromkeys(outcomes, ""))  # a step that has not run yet has no outcome

    for path in (work, temp):
        shutil.rmtree(path, ignore_errors=True)
    temp.mkdir(parents=True)
    env = {"PATH": os.environ["PATH"] + ":/opt/tools/maven/bin", "HOME": "/root", "LANG": "C.UTF-8", "CI": "true", "DOCKER_HOST": os.environ["DOCKER_HOST"],
           "GITHUB_WORKSPACE": str(work), "GITHUB_SHA": sha, "GITHUB_EVENT_NAME": "pull_request", "RUNNER_TEMP": str(temp), "RUNNER_OS": "Linux"}
    for key in ("GITHUB_ENV", "GITHUB_PATH", "GITHUB_OUTPUT", "GITHUB_STEP_SUMMARY"):
        env[key] = str(temp / key)
        (temp / key).touch()
    for scope in (workflow.get("env"), job.get("env")):
        env.update({k: expand(v, ctx) for k, v in (scope or {}).items()})
    deadline = time.time() + 60 * int(job.get("timeout-minutes", 60)) * 3  # this computer is slower than a hosted runner
    failed, first = False, ""
    with open(log_path, "wb", buffering=0) as log:
        # each job starts with no containers and no volumes, as a fresh hosted runner would. The volumes matter since the start
        # scripts keep an existing stack's data (deploy/synthetic/data-guards.sh): a named volume left by the previous job would
        # otherwise be taken for data to keep. This is the runner's own inner Docker, never the computer's.
        subprocess.run("docker ps -aq | xargs -r docker rm -fv; docker volume prune -af; docker network prune -f", shell=True, env=env, stdout=subprocess.DEVNULL)
        start_services(job.get("services") or {}, env, log)
        for number, step in enumerate(job["steps"], 1):
            title = step.get("name") or step.get("uses") or step.get("run", "").strip().splitlines()[0]
            if not condition(step.get("if"), failed, ctx):
                log.write(f"\n##### {number}. {title} [skipped]\n".encode())
                ctx[f"steps.{step.get('id')}.outcome"] = "skipped"
                continue
            log.write(f"\n##### {number}. {title}\n".encode())
            step_env = dict(env)
            for line in (temp / "GITHUB_PATH").read_text().split():
                step_env["PATH"] = line + ":" + step_env["PATH"]
            text = (temp / "GITHUB_ENV").read_text()
            if "<<" in text:
                raise Unsupported("multi-line GITHUB_ENV")
            step_env.update(line.split("=", 1) for line in text.splitlines() if "=" in line)
            step_env.update({k: expand(v, ctx) for k, v in (step.get("env") or {}).items()})
            code = 0
            if "uses" in step:
                action, w = step["uses"].split("@")[0], step.get("with") or {}
                if action == "actions/checkout":
                    code = run_step("git clone -q file:///work/src.git /work/repo && cd /work/repo && git checkout -q --detach origin/ci", env, "/work", log, 600)
                elif action == "actions/setup-java":
                    home = tool_path("java", expand(w["java-version"], ctx))
                    env.update(JAVA_HOME=str(home), PATH=f"{home}/bin:{env['PATH']}")
                elif action == "actions/setup-node":
                    env["PATH"] = f"{tool_path('node', w['node-version'])}/bin:{env['PATH']}"
            else:
                cwd = work / expand(step.get("working-directory", "."), ctx)
                code = run_step(expand(step["run"], ctx), step_env, cwd if cwd.is_dir() else "/work", log, deadline - time.time())
            ctx[f"steps.{step.get('id')}.outcome"] = "failure" if code else "success"
            if code and step.get("continue-on-error"):
                log.write(f"LOCAL-CI: exit {code}, step allows failure\n".encode())
            elif code:
                log.write(f"LOCAL-CI: step failed, exit {code}\n".encode())
                first = first or f"step {number} '{title}' exit {code}"
                failed = True
    if failed:
        return ("FAILED (allowed)" if job.get("continue-on-error") else "FAILED"), first
    return "PASSED", ""


def chosen(git, ref, base, only):
    """The workflows of this commit that were named, or that GitHub would select, and the number of changed files."""
    import yaml
    changed = subprocess.run(git + ["diff", "--name-only", f"{base}...{ref}"], capture_output=True, text=True, encoding="utf8", check=True).stdout.splitlines()
    packed = subprocess.run(git + ["archive", ref, ".github/workflows"], capture_output=True, check=True).stdout  # one Git call for all files
    picked = []
    with tarfile.open(fileobj=io.BytesIO(packed)) as files:
        for member in sorted(files.getmembers(), key=lambda m: m.name):
            stem = Path(member.name).stem
            if not member.isfile() or (only and not any(fnmatch.fnmatch(stem, p) for p in only)):
                continue
            workflow = yaml.safe_load(files.extractfile(member).read().decode("utf8"))
            if only or selected_for_pr(workflow, changed):
                picked.append((stem, workflow))
    return picked, len(changed)


# Runs in the separate container: does the chosen jobs and records each result. A fault of the runner is a failure.
def inside(base, only):
    picked, changed = chosen(["git", "--git-dir=/work/src.git"], "ci", base, only)
    results, logs = [], Path("/work/logs")
    shutil.rmtree(logs, ignore_errors=True)
    logs.mkdir()
    for stem, workflow in picked:
        for job_id, job in workflow["jobs"].items():
            try:
                rows = matrix_rows(job)
            except Unsupported as reason:
                results.append([f"{stem} / {job_id}", "NOT RUN", str(reason), 0])
                continue
            for row in rows:
                label = f"{stem} / {job_id}" + "".join(f" ({v})" for v in row.values())
                started = time.time()
                log = logs / (re.sub(r"[^\w.-]+", "_", label) + ".log")
                try:
                    state, note = run_job(workflow, job, row, base, log)
                except Unsupported as reason:
                    state, note = "NOT RUN", str(reason)
                except Exception as error:  # a runner fault is never a pass
                    state, note = "FAILED", f"local runner error: {type(error).__name__}: {error}"
                results.append([label, state, note, round(time.time() - started)])
                print(f"{state:8} {label} {note} [{results[-1][3]}s]", flush=True)
    (logs / "results.json").write_text(json.dumps({"changedFiles": changed, "results": results}))


# ---------- on this computer ----------
def docker(*args, **kw):
    return subprocess.run(["docker", *args], check=kw.pop("check", True), **kw)


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], check=True, capture_output=True, text=True, encoding="utf8").stdout.strip()


def remove_containers():
    for c in (JOB, ENGINE):
        docker("rm", "-f", c, check=False, capture_output=True)


def clean():
    remove_containers()
    for v in VOLUMES:
        docker("volume", "rm", "-f", v, check=False)
    docker("image", "rm", "-f", IMAGE, check=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--ref", default="HEAD")
    parser.add_argument("--base", default="origin/main")
    parser.add_argument("--only", action="append", default=[])
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--clean", action="store_true")
    parser.add_argument("--inside", action="store_true", help=argparse.SUPPRESS)
    a = parser.parse_args()
    if a.inside:
        return inside(a.base, a.only)
    if a.clean:
        return clean()
    root = Path(__file__).resolve().parents[1]
    sha, base = git(root, "rev-parse", a.ref + "^{commit}"), git(root, "rev-parse", a.base + "^{commit}")
    if a.list:  # only reads Git, starts nothing; needs the Python package pyyaml
        for stem, workflow in chosen(["git", "-C", str(root)], sha, base, a.only)[0]:
            print("\n".join(f"{stem} / {job_id}" for job_id in workflow["jobs"]))
        return 0
    if a.ref == "HEAD" and git(root, "status", "--porcelain", "--untracked-files=no"):
        print("Note: uncommitted changes are NOT tested; only commit " + sha)
    common = Path(git(root, "rev-parse", "--path-format=absolute", "--git-common-dir"))
    docker("build", "-q", "-t", IMAGE, "-", input=DOCKERFILE.encode(), stdout=subprocess.DEVNULL)
    remove_containers()
    work, engine_data, cache = VOLUMES
    try:
        # A separate Docker engine: jobs can use any container name or port without seeing this computer's containers.
        docker("run", "-d", "--privileged", "--name", ENGINE, "-v", f"{work}:/work", "-v", f"{engine_data}:/var/lib/docker",
               "docker:29-dind", "dockerd", "-H", "unix:///work/docker.sock", stdout=subprocess.DEVNULL)
        docker("run", "-d", "--name", JOB, "--network", "container:" + ENGINE, "-v", f"{work}:/work", "-v", f"{cache}:/root",
               "-v", f"{common}:/src.git:ro", "-e", "DOCKER_HOST=unix:///work/docker.sock", IMAGE, "sleep", "infinity", stdout=subprocess.DEVNULL)
        docker("exec", JOB, "bash", "-ec",
               "for i in $(seq 60); do docker info >/dev/null 2>&1 && break; sleep 1; done; docker info >/dev/null; "
               "rm -f /var/run/docker.sock; ln -s /work/docker.sock /var/run/docker.sock; git config --global safe.directory '*'; "
               "git config --global init.defaultBranch main; rm -rf /work/src.git; git init -q --bare /work/src.git; "
               "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=uploadpack.allowAnySHA1InWant GIT_CONFIG_VALUE_0=true "
               f"git --git-dir=/work/src.git fetch -q --update-shallow file:///src.git +{sha}:refs/heads/ci +{base}:refs/heads/main")
        for image in ("postgres:18.6",):  # reuse the copy already on this computer
            if docker("exec", JOB, "docker", "image", "inspect", image, check=False, capture_output=True).returncode \
                    and not docker("image", "inspect", image, check=False, capture_output=True).returncode:
                save = subprocess.Popen(["docker", "save", image], stdout=subprocess.PIPE)
                docker("exec", "-i", JOB, "docker", "load", "-q", stdin=save.stdout)
        docker("cp", "-q", str(Path(__file__).resolve()), JOB + ":/local_ci.py")
        args = ["--inside", "--base", base] + [x for o in a.only for x in ("--only", o)]
        docker("exec", JOB, "python3", "-u", "/local_ci.py", *args)
        out = root / ".local-ci" / f"{datetime.datetime.now():%Y%m%d-%H%M%S}-{sha[:8]}"
        out.parent.mkdir(exist_ok=True)
        docker("cp", "-q", JOB + ":/work/logs", str(out))
    finally:
        remove_containers()
    data = json.loads((out / "results.json").read_text("utf8"))
    rows = data["results"]
    count = {s: sum(r[1] == s for r in rows) for s in ("PASSED", "FAILED", "FAILED (allowed)", "NOT RUN", "SKIPPED")}
    summary = ", ".join(f"{n} {s}" for s, n in count.items() if n) or "no job selected"
    (out / "REPORT.md").write_text(
        f"# Local CI report\n\n- Commit: `{sha}`\n- Compared with: `{base}` ({data['changedFiles']} changed files)\n"
        f"- Selection: {'workflows ' + ', '.join(a.only) if a.only else 'jobs GitHub would select for a pull request'}\n"
        f"- Finished: {datetime.datetime.now().astimezone().isoformat(timespec='seconds')}\n- Result: **{summary}**\n\n"
        "Author-run on one computer. This is not GitHub CI, an independent review or a clinical or release approval.\n\n"
        "| Job | Result | Note | Seconds |\n| --- | --- | --- | ---: |\n"
        + "".join("| " + " | ".join(str(c).replace("|", "\\|").replace("\n", " ") for c in r) + " |\n" for r in rows), "utf8")
    print(f"\n{summary}\nReport: {out / 'REPORT.md'}")
    return 1 if count["FAILED"] else 3 if count["NOT RUN"] or not rows else 0


if __name__ == "__main__":
    sys.exit(main())
