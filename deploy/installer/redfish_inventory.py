#!/usr/bin/env python3
"""Read bounded hardware inventory through an explicitly configured HTTPS Redfish service."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import ssl
import stat
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, HTTPSHandler, ProxyHandler, Request, build_opener


class RedfishError(ValueError):
    pass


class RefuseRedirects(HTTPRedirectHandler):
    def redirect_request(self, request, file, code, message, headers, new_url):
        raise RedfishError("redfish_redirect_refused")


def origin(value: str) -> str:
    parsed = urlsplit(value)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
        raise RedfishError("redfish_https_origin_required")
    try:
        port = parsed.port
    except ValueError as error:
        raise RedfishError("redfish_port_invalid") from error
    if port is not None and not 1 <= port <= 65535:
        raise RedfishError("redfish_port_invalid")
    return value.rstrip("/")


def token_from_file(path: Path) -> str:
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_size > 4096:
        raise RedfishError("redfish_token_file_invalid")
    if os.name == "posix" and stat.S_IMODE(info.st_mode) & 0o077:
        raise RedfishError("redfish_token_permissions_unsafe")
    token = path.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"[A-Za-z0-9._~+/-]{16,4096}={0,2}", token):
        raise RedfishError("redfish_token_invalid")
    return token


def text(value):
    if not isinstance(value, str):
        return None
    return "".join(character for character in value if character.isprintable())[:180]


def number(value):
    if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= 10**9:
        return value
    return None


class RedfishInventory:
    def __init__(self, endpoint: str, token: str, ca_file: str | None = None):
        self.endpoint = origin(endpoint)
        self.token = token
        context = ssl.create_default_context(cafile=ca_file)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        self.opener = build_opener(ProxyHandler({}), HTTPSHandler(context=context), RefuseRedirects())

    def get(self, path: str) -> dict:
        if not re.fullmatch(r"/redfish/v1/Systems(?:/[A-Za-z0-9_-]{1,128})?", path):
            raise RedfishError("redfish_path_refused")
        request = Request(self.endpoint + path, headers={"X-Auth-Token": self.token, "Accept": "application/json"}, method="GET")
        try:
            with self.opener.open(request, timeout=8) as response:
                if response.status != 200 or response.headers.get_content_type() != "application/json":
                    raise RedfishError("redfish_response_invalid")
                body = response.read(1024 * 1024 + 1)
            if len(body) > 1024 * 1024:
                raise RedfishError("redfish_response_too_large")
            document = json.loads(body)
            if not isinstance(document, dict):
                raise RedfishError("redfish_response_invalid")
            return document
        except (HTTPError, URLError, TimeoutError, OSError, json.JSONDecodeError) as error:
            raise RedfishError("redfish_unavailable_or_invalid") from error

    def collect(self) -> dict:
        collection = self.get("/redfish/v1/Systems")
        members = collection.get("Members")
        if not isinstance(members, list) or len(members) > 8:
            raise RedfishError("redfish_system_collection_invalid")
        systems = []
        for member in members:
            path = member.get("@odata.id") if isinstance(member, dict) else None
            if not isinstance(path, str):
                raise RedfishError("redfish_member_invalid")
            document = self.get(path)
            processors = document.get("ProcessorSummary")
            memory = document.get("MemorySummary")
            status = document.get("Status")
            processors = processors if isinstance(processors, dict) else {}
            memory = memory if isinstance(memory, dict) else {}
            status = status if isinstance(status, dict) else {}
            systems.append({
                "manufacturer": text(document.get("Manufacturer")),
                "model": text(document.get("Model")),
                "processorModel": text(processors.get("Model")),
                "processorCount": number(processors.get("Count")),
                "memoryGiB": number(memory.get("TotalSystemMemoryGiB")),
                "powerState": text(document.get("PowerState")),
                "health": text(status.get("Health")),
                "healthRollup": text(status.get("HealthRollup")),
                "state": text(status.get("State")),
            })
        return {
            "source": "redfish-read-only",
            "observedAt": datetime.now(timezone.utc).isoformat(),
            "systems": systems,
            "complete": not bool(collection.get("Members@odata.nextLink")),
            "clinicalWorkloadCapacityVerified": False,
            "vendorCompatibilityQualified": False,
        }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--token-file", type=Path, required=True)
    parser.add_argument("--ca-file")
    args = parser.parse_args()
    try:
        result = RedfishInventory(args.endpoint, token_from_file(args.token_file), args.ca_file).collect()
    except (RedfishError, OSError, ValueError) as error:
        print(json.dumps({"status": "UNAVAILABLE", "code": str(error) if isinstance(error, RedfishError) else "redfish_configuration_invalid"}))
        return 2
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
