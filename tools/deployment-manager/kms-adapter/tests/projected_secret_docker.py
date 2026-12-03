#!/usr/bin/env python3
"""Run projected Secret custody regression in a disposable, network-disabled Java25 container."""
from __future__ import annotations
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile

HERE = Path(__file__).resolve().parents[1]
IMAGE = "eclipse-temurin@sha256:a98128a57de944a72bd31fbc79b898edd5a5864d3652071d5bbd2160ab7d7dce"
spec = importlib.util.spec_from_file_location("projected_adapter_build", HERE / "build.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def run():
    with tempfile.TemporaryDirectory(prefix="medicuria-projected-test-") as directory:
        root = Path(directory)
        builder.build(root / "build")
        classes = root / "tests"
        classes.mkdir()
        subprocess.run([str(builder.jdk_home() / "bin/javac"), "--release", "25", "-cp", str(root / "build/classes"), "-d", str(classes), str(HERE / "tests/ProjectedCustodyTest.java")], check=True, capture_output=True)
        result = subprocess.run(["docker", "run", "--rm", "--network", "none", "--read-only", "--tmpfs", "/tmp:rw,nosuid,nodev,size=128m", "-v", f"{root}:/test:ro", "--entrypoint", "java", IMAGE, "-cp", "/test/tests:/test/build/classes", "org.medicuria.sedm.kms.ProjectedCustodyTest"], check=True, capture_output=True, text=True, timeout=45)
        return {"image": IMAGE, "result": json.loads(result.stdout), "liveCluster": False}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--execute-disposable", action="store_true")
    options = parser.parse_args()
    if not options.execute_disposable: parser.error("explicit --execute-disposable required")
    print(json.dumps(run(), indent=2))
