#!/usr/bin/env python3
"""Compile the isolated Java 25 transit adapter against the existing clinical SPI."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent


def jdk_home() -> Path:
    candidates = [os.environ.get("JAVA_HOME", ""), r"C:\medicuria\tools\jdk\jdk-25.0.5+8"]
    for candidate in candidates:
        if candidate and (Path(candidate) / "bin" / ("javac.exe" if os.name == "nt" else "javac")).exists():
            version = subprocess.run([str(Path(candidate) / "bin" / "javac"), "-version"], capture_output=True, text=True)
            if version.returncode == 0 and version.stdout.strip().startswith("javac 25."):
                return Path(candidate)
    compiler = shutil.which("javac")
    if compiler:
        version = subprocess.run([compiler, "-version"], capture_output=True, text=True)
        if version.returncode == 0 and version.stdout.strip().startswith("javac 25."):
            return Path(compiler).resolve().parents[1]
    raise RuntimeError("Java 25 JDK required")


def build(output: Path) -> Path:
    home = jdk_home()
    output.mkdir(parents=True, exist_ok=True)
    sources = sorted((HERE / "src/main/java").rglob("*.java"))
    spi = ROOT / "services/clinical-core/src/main/java/org/medicuria/production/ClinicalKmsProvider.java"
    jar = output / "medicuria-transit-kms-adapter.jar"
    # Always build from fresh classes. A previous local test compile must never
    # contaminate the production ServiceLoader JAR.
    with tempfile.TemporaryDirectory(prefix=".compile-", dir=output) as work:
        classes = Path(work)
        subprocess.run([str(home / "bin/javac"), "--release", "25", "-encoding", "UTF-8", "-d", str(classes), str(spi), *map(str, sources)], check=True)
        subprocess.run([str(home / "bin/jar"), "--create", "--date=2020-01-01T00:00:00Z", "--file", str(jar), "-C", str(classes), "org/medicuria/sedm", "-C", str(HERE / "src/main/resources"), "META-INF"], check=True)
        shutil.copytree(classes, output / "classes", dirs_exist_ok=True)
    return jar


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=HERE / "build")
    arguments = parser.parse_args()
    result = build(arguments.output.resolve())
    print(json.dumps({"artifact": str(result), "sha256": hashlib.sha256(result.read_bytes()).hexdigest(), "productionAccepted": False}))
